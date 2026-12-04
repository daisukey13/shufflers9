import { Suspense } from 'react'
import Link from 'next/link'
import AuthCallbackHandler from '@/components/auth/AuthCallbackHandler'

// toyoura.online のトップページ：競技別ランキングと、マイナースポーツリーグ（大会）への入り口
const rankings = [
  {
    name: 'テーブルシャッフルボード',
    club: '豊浦シャッフラーズクラブ',
    href: '/shufflers',
    image: '/shuffleboard-puck-blue.png',
    accent: 'from-sky-500/25 to-blue-900/10 border-sky-400/40',
  },
  {
    name: 'コーンホール',
    club: null,
    href: null,
    image: '/cornhole-bag-red.svg',
    accent: 'from-orange-500/15 to-orange-900/5 border-orange-400/25',
  },
  {
    name: 'モルック',
    club: null,
    href: null,
    image: '/molkky-stick.svg',
    accent: 'from-emerald-500/15 to-emerald-900/5 border-emerald-400/25',
  },
] as const

export default function PortalPage() {
  const year = new Date().getFullYear()
  return (
    <div className="min-h-screen flex flex-col bg-[#0b1520] text-amber-50">
      {/* メール認証のリンクがトップに戻ってきたときの処理 */}
      <Suspense><AuthCallbackHandler /></Suspense>

      <main className="flex-1 w-full max-w-4xl mx-auto px-5 py-12 sm:py-16">
        <header className="mb-12">
          <p className="text-xs tracking-[0.25em] text-amber-400/80 mb-2">TOYOURA MINOR SPORTS LEAGUE</p>
          <h1 className="text-3xl sm:text-4xl font-bold leading-tight">豊浦マイナースポーツリーグ</h1>
          <p className="mt-3 text-sm sm:text-base text-gray-400">
            豊浦町で楽しむ、テーブルシャッフルボード・コーンホール・モルック。
          </p>
        </header>

        <section className="mb-12">
          <h2 className="text-lg font-bold mb-4 text-amber-100">ランキング</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {rankings.map(r => {
              const body = (
                <div className={`h-full rounded-2xl border bg-gradient-to-br ${r.accent} p-5 flex flex-col gap-3 ${r.href ? 'hover:brightness-125 transition' : ''}`}>
                  <div className="flex items-center gap-3">
                    {r.image
                      ? <img src={r.image} alt="" className="w-10 h-10 object-contain" />
                      : <span className="w-10 h-10 rounded-full bg-white/5 border border-white/10" aria-hidden="true" />}
                    <h3 className="font-bold text-base leading-snug">{r.name}</h3>
                  </div>
                  <p className="text-sm text-gray-400 flex-1">
                    {r.club ?? 'ランキングは準備中です'}
                  </p>
                  {r.href
                    ? <span className="text-sm font-semibold text-amber-400">ランキングを見る →</span>
                    : <span className="text-xs font-semibold text-gray-500 border border-gray-600 rounded-full px-2 py-0.5 self-start">準備中</span>}
                </div>
              )
              return r.href
                ? <Link key={r.name} href={r.href} className="block">{body}</Link>
                : <div key={r.name} aria-disabled="true">{body}</div>
            })}
          </div>
        </section>

        <section>
          <h2 className="text-lg font-bold mb-4 text-amber-100">マイナースポーツリーグ</h2>
          <Link href="/league" className="block rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-500/20 to-amber-900/5 p-6 hover:brightness-125 transition">
            <h3 className="font-bold text-lg">大会一覧</h3>
            <p className="mt-1 text-sm text-gray-400">
              3競技を回る大会の日程・結果と、大会当日のライブ速報
            </p>
            <span className="mt-3 inline-block text-sm font-semibold text-amber-400">大会を見る →</span>
          </Link>
          <Link href="/league/rules" className="mt-3 inline-block text-sm text-gray-400 hover:text-amber-300">
            3競技のルール説明 →
          </Link>
        </section>
      </main>

      <footer className="border-t border-yellow-600/20">
        <div className="max-w-4xl mx-auto px-5 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-500">
          <p>© {year} 豊浦マイナースポーツリーグ</p>
          <div className="flex gap-4">
            <Link href="/terms" className="hover:text-amber-400 transition">利用規約</Link>
            <Link href="/privacy" className="hover:text-amber-400 transition">個人情報の取り扱い</Link>
            <Link href="/contact" className="hover:text-amber-400 transition">お問い合わせ</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
