import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { hasMfa, mfaUrl } from '@/lib/auth/mfa'
import LogoutButton from '@/components/ui/LogoutButton'

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: player } = await supabase
    .from('players')
    .select('is_admin')
    .eq('user_id', user.id)
    .single()

  if (!player?.is_admin) redirect('/shufflers')
  // 管理画面は2段階認証（認証アプリの数字）を済ませたログインだけ
  if (!(await hasMfa(supabase))) redirect(mfaUrl('/shufflers/admin'))

  return (
    <div className="min-h-screen bg-transparent text-white">
      <header className="bg-[#12082a]/90 border-b border-purple-900/40 sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-6">
          <Link href="/shufflers" className="text-gray-400 hover:text-white text-sm transition">← サイトへ</Link>
          <Link href="/shufflers/admin" className="text-white font-bold hover:text-purple-400 transition">
            管理画面
          </Link>
          <div className="ml-auto flex items-center gap-5">
            <Link href="/mfa" className="text-gray-400 hover:text-white text-sm transition">2段階認証の設定</Link>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 py-8">
        {children}
      </main>
    </div>
  )
}