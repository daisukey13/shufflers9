// 大会ライブ画面（lib/league/app.js）が使うデータ保存の仕組みを、Supabase で用意する。
// 画面側は「doc(path) / collection(name)」という形で読み書きする（試作版と同じ形）。
// データは league_docs テーブルに、大会ID＋path ごとに1行ずつ保存する。
import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js'

type Data = Record<string, unknown>
type DocSnap = {
  id: string
  exists: boolean
  data: () => Data | undefined
  metadata: { fromCache: boolean; hasPendingWrites: boolean }
}
type QuerySnap = { docs: DocSnap[]; size: number; empty: boolean; metadata: { fromCache: boolean; hasPendingWrites: boolean } }
type DbError = { code: string; message: string }
type Listener =
  | { kind: 'doc'; path: string; next: (s: DocSnap) => void }
  | { kind: 'col'; col: string; next: (s: QuerySnap) => void }

const BUCKET = 'league-media'

function toDbError(e: unknown): DbError {
  const err = e as { code?: string; message?: string; status?: number } | null
  const code = err?.code ?? ''
  // 権限なし（RLS）・書き込めない → 画面は「閲覧のみ」に切り替える
  if (code === '42501' || code === 'PGRST301' || err?.status === 401 || err?.status === 403) {
    return { code: 'invalid_argument', message: err?.message ?? 'permission denied' }
  }
  if (code === '23514' || code === '22P02') return { code: 'invalid_argument', message: err?.message ?? 'invalid' }
  return { code: 'unavailable', message: err?.message ?? 'unavailable' }
}

export class LeagueStore {
  private cache = new Map<string, Data>()
  private listeners = new Set<Listener>()
  private loaded = false
  private channel: RealtimeChannel | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private disposed = false
  private onWake = () => { void this.refresh() }

  constructor(private sb: SupabaseClient, private eventId: string) {}

  async start() {
    await this.refresh()
    if (this.disposed) return
    try {
      // 名前は画面ごとに変える（同じ名前だと、閉じかけの前の接続と取り違えるため）
      this.channel = this.sb
        .channel(`league-docs-${this.eventId}-${Math.random().toString(36).slice(2, 10)}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'league_docs', filter: `event_id=eq.${this.eventId}` },
          payload => {
            if (payload.eventType === 'DELETE') {
              const old = payload.old as { path?: string }
              if (old?.path && this.cache.delete(old.path)) this.emit(old.path)
            } else {
              const row = payload.new as { path: string; data: Data }
              this.cache.set(row.path, row.data)
              this.emit(row.path)
            }
          },
        )
        .subscribe()
    } catch {
      // Realtime につながらなくても、下の定期読み直しで更新は届く
      this.channel = null
    }
    // 通信が途切れても、30秒ごとと画面に戻ったときに読み直して追いつく
    this.timer = setInterval(() => { void this.refresh() }, 30000)
    window.addEventListener('online', this.onWake)
    document.addEventListener('visibilitychange', this.onWake)
  }

  dispose() {
    this.disposed = true
    if (this.channel) void this.sb.removeChannel(this.channel)
    if (this.timer) clearInterval(this.timer)
    window.removeEventListener('online', this.onWake)
    document.removeEventListener('visibilitychange', this.onWake)
    this.listeners.clear()
  }

  private async refresh() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && this.loaded) return
    const { data, error } = await this.sb.from('league_docs').select('path, data').eq('event_id', this.eventId)
    if (error) return
    const next = new Map<string, Data>()
    for (const row of data ?? []) next.set(row.path as string, row.data as Data)
    const changed = new Set<string>()
    for (const [p, d] of next) if (JSON.stringify(this.cache.get(p)) !== JSON.stringify(d)) changed.add(p)
    for (const p of this.cache.keys()) if (!next.has(p)) changed.add(p)
    this.cache = next
    const first = !this.loaded
    this.loaded = true
    if (first) this.emitAll()
    else changed.forEach(p => this.emit(p))
  }

  private snap(path: string): DocSnap {
    const d = this.cache.get(path)
    return {
      id: path.split('/').pop() ?? path,
      exists: d !== undefined,
      data: () => d,
      metadata: { fromCache: false, hasPendingWrites: false },
    }
  }

  private qsnap(col: string): QuerySnap {
    const depth = col.split('/').length + 1
    const docs = [...this.cache.keys()]
      .filter(p => p.startsWith(col + '/') && p.split('/').length === depth)
      .sort()
      .map(p => this.snap(p))
    return { docs, size: docs.length, empty: docs.length === 0, metadata: { fromCache: false, hasPendingWrites: false } }
  }

  private emit(path: string) {
    for (const l of [...this.listeners]) {
      if (l.kind === 'doc' && l.path === path) l.next(this.snap(path))
      if (l.kind === 'col' && path.startsWith(l.col + '/') && path.split('/').length === l.col.split('/').length + 1) l.next(this.qsnap(l.col))
    }
  }

  private emitAll() {
    for (const l of [...this.listeners]) {
      if (l.kind === 'doc') l.next(this.snap(l.path))
      else l.next(this.qsnap(l.col))
    }
  }

  private listen(l: Listener) {
    this.listeners.add(l)
    if (this.loaded) queueMicrotask(() => {
      if (!this.listeners.has(l)) return
      if (l.kind === 'doc') l.next(this.snap(l.path))
      else l.next(this.qsnap(l.col))
    })
    return () => { this.listeners.delete(l) }
  }

  private async write(path: string, data: Data) {
    const { error } = await this.sb
      .from('league_docs')
      .upsert({ event_id: this.eventId, path, data, updated_at: new Date().toISOString() }, { onConflict: 'event_id,path' })
    if (error) throw toDbError(error)
    this.cache.set(path, data)
    this.emit(path)
  }

  private async remove(path: string) {
    const { error } = await this.sb.from('league_docs').delete().eq('event_id', this.eventId).eq('path', path)
    if (error) throw toDbError(error)
    if (this.cache.delete(path)) this.emit(path)
  }

  doc(path: string) {
    return {
      id: path.split('/').pop() ?? path,
      path,
      get: async () => this.snap(path),
      set: (data: Data) => this.write(path, JSON.parse(JSON.stringify(data))),
      update: async (data: Data) => {
        const cur = this.cache.get(path)
        if (!cur) throw { code: 'invalid_argument', message: 'document does not exist' } as DbError
        await this.write(path, { ...cur, ...JSON.parse(JSON.stringify(data)) })
      },
      delete: () => this.remove(path),
      onSnapshot: (next: (s: DocSnap) => void, _err?: (e: DbError) => void) => this.listen({ kind: 'doc', path, next }),
    }
  }

  collection(col: string) {
    return {
      path: col,
      doc: (id: string) => this.doc(col + '/' + id),
      get: async () => this.qsnap(col),
      onSnapshot: (next: (s: QuerySnap) => void, _err?: (e: DbError) => void) => this.listen({ kind: 'col', col, next }),
    }
  }
}

// 写真・動画の保存（Supabase Storage）。管理者だけが使える
export function createAssets(sb: SupabaseClient, eventId: string) {
  const store = sb.storage.from(BUCKET)
  return {
    upload: async (blob: Blob) => {
      const type = blob.type || 'application/octet-stream'
      const ext = type.includes('jpeg') ? 'jpg' : type.includes('png') ? 'png' : type.includes('mp4') ? 'mp4' : type.includes('webm') ? 'webm' : type.includes('quicktime') ? 'mov' : 'bin'
      const path = `${eventId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
      const { error } = await store.upload(path, blob, { contentType: type, upsert: false })
      if (error) throw toDbError(error)
      const { data } = store.getPublicUrl(path)
      return { id: path, url: data.publicUrl, sizeBytes: blob.size, contentType: type }
    },
    delete: async (id: string) => {
      if (!id.startsWith(eventId + '/')) return
      const { error } = await store.remove([id])
      if (error) throw toDbError(error)
    },
    list: async () => {
      const { data, error } = await store.list(eventId, { limit: 1000 })
      if (error) throw toDbError(error)
      return { assets: (data ?? []).filter(f => f.name && f.id).map(f => ({ id: `${eventId}/${f.name}` })), usage: {} }
    },
  }
}
