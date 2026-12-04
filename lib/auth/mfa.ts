import type { SupabaseClient } from '@supabase/supabase-js'

// 管理者は2段階認証（認証アプリの6桁の数字）を済ませたログインでなければ管理操作をできない。
// Supabase のアクセストークンの aal が 'aal2' なら2段階認証済み。
// getClaims() はトークンの署名を確かめてから中身を返すので、サーバー側の判定に使える。
export async function hasMfa(supabase: SupabaseClient): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getClaims()
    return data?.claims?.aal === 'aal2'
  } catch {
    return false
  }
}

export const MFA_REQUIRED_MESSAGE = '2段階認証が必要です。ログインし直して、認証アプリの数字を入力してください'

// ログイン後の戻り先として使ってよいのは、このサイトの中のアドレスだけ
export function safeNext(next: unknown): string | null {
  if (typeof next !== 'string') return null
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null
  if (next.length > 300) return null
  return next
}

export function mfaUrl(next: string) {
  return `/mfa?next=${encodeURIComponent(next)}`
}
