import Link from 'next/link'

export const metadata = { title: '大会一覧 | 豊浦マイナースポーツリーグ' }

// 大会一覧（大会ライブの機能は次の段階で追加）
export default function LeagueIndexPage() {
  return (
    <div className="min-h-screen bg-[#0b1520] text-amber-50">
      <main className="max-w-4xl mx-auto px-5 py-12">
        <Link href="/" className="text-sm text-gray-400 hover:text-amber-300">← トップへ</Link>
        <h1 className="mt-4 text-2xl font-bold">マイナースポーツリーグ 大会一覧</h1>
        <p className="mt-6 text-gray-400">大会の情報は準備中です。</p>
      </main>
    </div>
  )
}
