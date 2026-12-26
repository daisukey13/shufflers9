'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatEventDate, type LeagueEvent } from '@/lib/league/events'
import { getLeagueRole } from '@/lib/league/role'

const DEFAULT_TITLE = '3種競技大会'
const TITLE_2 = '2種競技 テスト大会'

export default function LeagueIndexClient({ events }: { events: LeagueEvent[] }) {
  const router = useRouter()
  const [isAdmin, setIsAdmin] = useState(false)
  const [date, setDate] = useState('')
  const [title, setTitle] = useState(DEFAULT_TITLE)
  // 3＝3種競技（6〜8チーム）、2＝2種競技（SB・CH、4チーム）
  const [kind, setKind] = useState<'3' | '2'>('3')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [armDelete, setArmDelete] = useState<string | null>(null)

  useEffect(() => {
    // 大会の作成・削除は、2段階認証を済ませた管理者だけ
    getLeagueRole(createClient()).then(r => setIsAdmin(r === 'admin'))
  }, [])

  async function createEvent(e: React.FormEvent) {
    e.preventDefault()
    setMsg('')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setMsg('実施日を選んでください'); return }
    const t = title.trim().slice(0, 60) || (kind === '2' ? TITLE_2 : DEFAULT_TITLE)
    setBusy(true)
    const sb = createClient()
    // 同じ日に2つ目の大会を作るときは 2026-01-17-2 のように番号を付ける
    const taken = new Set(events.map(ev => ev.slug))
    let slug = date
    for (let n = 2; taken.has(slug); n++) slug = `${date}-${n}`
    const { data, error } = await sb.from('league_events').insert({ slug, event_date: date, title: t }).select('id').single()
    if (error || !data) { setBusy(false); setMsg('作成できませんでした（管理者としてログインしているか確認してください）'); return }
    await sb.from('league_docs').insert({ event_id: data.id, path: 'event/config', data: { title: t, format: kind === '2' ? 4 : 6, fmtFixed: kind === '2', teams: {}, seeds: null } })
    router.push(`/league/${slug}#admin`)
  }

  function changeKind(k: '3' | '2') {
    setKind(k)
    // 大会名を書きかえていなければ、種類に合わせた名前にする
    if (title === DEFAULT_TITLE || title === TITLE_2) setTitle(k === '2' ? TITLE_2 : DEFAULT_TITLE)
  }

  async function deleteEvent(ev: LeagueEvent) {
    if (armDelete !== ev.id) { setArmDelete(ev.id); return }
    setArmDelete(null)
    setBusy(true)
    const sb = createClient()
    // 写真・動画のファイルも消す
    const { data: files } = await sb.storage.from('league-media').list(ev.id, { limit: 1000 })
    if (files?.length) await sb.storage.from('league-media').remove(files.map(f => `${ev.id}/${f.name}`))
    const { error } = await sb.from('league_events').delete().eq('id', ev.id)
    setBusy(false)
    if (error) { setMsg('削除できませんでした'); return }
    router.refresh()
  }

  return (
    <>
      {isAdmin && (
        <form onSubmit={createEvent} className="mt-8 rounded-2xl border border-amber-400/30 bg-amber-500/5 p-5">
          <h2 className="font-bold text-amber-100">新しい大会を作る（管理者）</h2>
          <fieldset className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <legend className="text-gray-400 mb-1">大会の種類</legend>
            {([['3', '3種競技（SB・CH・モルック／6〜8チーム）'], ['2', '2種競技（SB・CH／4チーム）']] as const).map(([k, label]) => (
              <label key={k} className="flex items-center gap-2">
                <input type="radio" name="kind" checked={kind === k} onChange={() => changeKind(k)} className="accent-amber-500 w-4 h-4" />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr_auto] items-end">
            <label className="text-sm">
              <span className="block text-gray-400 mb-1">実施日</span>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} required
                className="w-full h-11 rounded-lg bg-[#0b1520] border border-gray-600 px-3 text-amber-50" />
            </label>
            <label className="text-sm">
              <span className="block text-gray-400 mb-1">大会名</span>
              <input type="text" value={title} onChange={e => setTitle(e.target.value)} maxLength={60}
                className="w-full h-11 rounded-lg bg-[#0b1520] border border-gray-600 px-3 text-amber-50" />
            </label>
            <button type="submit" disabled={busy}
              className="h-11 px-5 rounded-lg bg-amber-500 text-[#2b2000] font-bold hover:bg-amber-400 disabled:opacity-50">
              作成する
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-500">作成すると、その大会の本部画面が開きます。アドレスは /league/実施日 になります。</p>
          {msg && <p className="mt-2 text-sm text-red-400">{msg}</p>}
        </form>
      )}

      {events.length === 0 ? (
        <p className="mt-10 text-gray-400">まだ大会はありません。</p>
      ) : (
        <ul className="mt-8 grid gap-4">
          {events.map(ev => (
            <li key={ev.id} className="rounded-2xl border border-sky-400/25 bg-gradient-to-br from-sky-500/10 to-transparent p-5">
              <p className="text-sm text-amber-400 font-semibold">{formatEventDate(ev.event_date)}</p>
              <h2 className="mt-1 text-lg font-bold">{ev.title}</h2>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <Link href={`/league/${ev.slug}`} className="font-semibold text-amber-300 hover:text-amber-200">順位・結果を見る →</Link>
                <Link href={`/league/${ev.slug}#display`} className="text-gray-300 hover:text-amber-200">会場の画面（ライブ）</Link>
                {isAdmin && <Link href={`/league/${ev.slug}#admin`} className="text-gray-300 hover:text-amber-200">本部</Link>}
                {isAdmin && (
                  <button type="button" onClick={() => deleteEvent(ev)} disabled={busy}
                    className={`ml-auto text-xs ${armDelete === ev.id ? 'text-white bg-red-600 rounded px-2 py-1' : 'text-red-400 hover:text-red-300'}`}>
                    {armDelete === ev.id ? '本当に削除する（元に戻せません）' : 'この大会を削除'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
