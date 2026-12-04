'use client'

import { useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { LeagueStore, createAssets } from '@/lib/league/shim'

// 大会ライブ画面を動かす。画面そのものは lib/league/app.js（試作版から移植）で、
// データの読み書きを Supabase につなぐ部分をここで渡す。
export default function LeagueLive({ eventId, title }: { eventId: string; title: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let disposed = false
    let stopApp: (() => void) | null = null
    const sb = createClient()
    const store = new LeagueStore(sb, eventId)
    const storeReady = store.start().then(() => true, () => false)
    const mediaBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/league-media/`

    // 管理者（players.is_admin）だけが得点入力・タイマー操作・写真の送信をできる
    const adminReady = (async () => {
      const { data: { user } } = await sb.auth.getUser()
      if (!user) return false
      const { data } = await sb.from('players').select('is_admin').eq('user_id', user.id).maybeSingle()
      return !!data?.is_admin
    })().catch(() => false)

    const claude = {
      use: async (name: string) => {
        if (name === 'db') return (await storeReady) ? store : null
        if (name === 'user') {
          const admin = await adminReady
          return { can: async () => admin, isOwner: () => admin, canEdit: () => admin }
        }
        if (name === 'assets') return (await adminReady) ? createAssets(sb, eventId) : null
        return null
      },
    }

    import('@/lib/league/app').then(({ startLeagueApp }) => {
      if (disposed || !ref.current) return
      stopApp = startLeagueApp(ref.current, { claude, title, mediaBase })
    })

    return () => {
      disposed = true
      stopApp?.()
      store.dispose()
    }
  }, [eventId, title])

  return <div ref={ref} className="lg-root" />
}
