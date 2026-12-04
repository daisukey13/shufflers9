import Header from '@/components/layout/Header'
import Footer from '@/components/layout/Footer'
import PuckBackground from '@/components/layout/PuckBackground'
import { shufflersMetadata } from '@/lib/site'

// 会員登録・パスワード再設定・規約など、シャッフラーズクラブ共通のページ
export const metadata = shufflersMetadata

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen flex flex-col">
      <PuckBackground />
      <Header />
      <main className="flex-1">
        {children}
      </main>
      <Footer />
    </div>
  )
}
