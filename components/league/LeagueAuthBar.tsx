'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { getLeagueRole, loginHref, mfaHref, type LeagueRole } from '@/lib/league/role'

// 大会ページの「管理者ログイン / ログアウト」。ログイン後は今のページ（#admin なども）に戻る。
export default function LeagueAuthBar({ role: given, tone = 'dark' }: { role?: LeagueRole | null; tone?: 'dark' | 'light' }) {
  const [fetched, setFetched] = useState<LeagueRole | null>(null)
  const role = given ?? fetched

  useEffect(() => {
    if (given !== undefined) return
    let alive = true
    getLeagueRole(createClient()).then(r => { if (alive) setFetched(r) })
    return () => { alive = false }
  }, [given])

  if (!role) return null

  const link = tone === 'dark' ? 'text-gray-400 hover:text-amber-300' : 'text-[#5f6c79] hover:text-[#0d6a61]'
  const label = tone === 'dark' ? 'text-gray-500' : 'text-[#5f6c79]'

  async function logout() {
    await createClient().auth.signOut()
    window.location.reload()
  }

  return (
    <div className="flex items-center justify-end gap-4 text-sm">
      {role === 'guest' && (
        <button type="button" onClick={() => { window.location.href = loginHref() }} className={link}>管理者ログイン</button>
      )}
      {role === 'admin_mfa' && (
        <button type="button" onClick={() => { window.location.href = mfaHref() }}
          className="font-semibold text-amber-600 hover:text-amber-500 underline underline-offset-2">2段階認証を済ませる</button>
      )}
      {role === 'admin' && <span className={`text-xs ${label}`}>管理者でログイン中</span>}
      {role !== 'guest' && (
        <button type="button" onClick={logout} className={link}>ログアウト</button>
      )}
    </div>
  )
}
