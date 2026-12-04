import type { SupabaseClient } from '@supabase/supabase-js'

// 大会ページを開いている人の立場
// guest: ログインしていない / member: 会員 / admin_mfa: 管理者だが2段階認証がまだ / admin: 管理者（2段階認証済み）
export type LeagueRole = 'guest' | 'member' | 'admin_mfa' | 'admin'

export async function getLeagueRole(sb: SupabaseClient): Promise<LeagueRole> {
  try {
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return 'guest'
    const { data } = await sb.from('players').select('is_admin').eq('user_id', user.id).maybeSingle()
    if (!data?.is_admin) return 'member'
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    return aal?.currentLevel === 'aal2' ? 'admin' : 'admin_mfa'
  } catch {
    return 'guest'
  }
}

// いま開いているページ（#admin などを含む）へ戻ってくるためのアドレス
export function herePath() {
  return window.location.pathname + window.location.search + window.location.hash
}
export function loginHref() {
  return `/login?next=${encodeURIComponent(herePath())}`
}
export function mfaHref() {
  return `/mfa?next=${encodeURIComponent(herePath())}`
}
