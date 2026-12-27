'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { LeagueStore, createAssets } from '@/lib/league/shim'
import { getLeagueRole, type LeagueRole } from '@/lib/league/role'
import LeagueAuthBar from './LeagueAuthBar'

// 大会ライブ画面を動かす。画面そのものは lib/league/app.js（試作版から移植）で、
// データの読み書きを Supabase につなぐ部分をここで渡す。
export default function LeagueLive({ eventId, title }: { eventId: string; title: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [role, setRole] = useState<LeagueRole | null>(null)

  useEffect(() => {
    let disposed = false
    let stopApp: (() => void) | null = null
    const sb = createClient()
    const store = new LeagueStore(sb, eventId)
    const storeReady = store.start().then(() => true, () => false)
    const mediaBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/league-media/`

    // 2段階認証を済ませた管理者（players.is_admin）だけが得点入力・タイマー操作・写真の送信をできる
    const roleReady = getLeagueRole(sb).then(r => { if (!disposed) setRole(r); return r })
    const adminReady = roleReady.then(r => r === 'admin')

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
      stopApp = startLeagueApp(ref.current, { claude, title, mediaBase, roleReady })
    })

    return () => {
      disposed = true
      stopApp?.()
      store.dispose()
    }
  }, [eventId, title])

  return (
    <div className="relative">
      {/* プロジェクタ表示（#display）のときは画面全体を覆うので、この帯は隠れる */}
      <div className="absolute right-4 top-3 z-10 print:hidden">
        <LeagueAuthBar role={role} tone="light" />
      </div>
      <div ref={ref} className="lg-root" />
    </div>
  )
}
