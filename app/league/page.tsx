import Link from 'next/link'
import { listLeagueEvents } from '@/lib/league/events'
import LeagueIndexClient from '@/components/league/LeagueIndexClient'
import LeagueAuthBar from '@/components/league/LeagueAuthBar'

export const metadata = { title: '大会一覧 | 豊浦マイナースポーツリーグ' }
export const dynamic = 'force-dynamic'

// マイナースポーツリーグの大会一覧（/league）。各大会は /league/実施年月日
export default async function LeagueIndexPage() {
  const events = await listLeagueEvents()
  return (
    <div className="min-h-screen bg-[#0b1520] text-amber-50">
      <main className="max-w-4xl mx-auto px-5 py-12">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" className="text-sm text-gray-400 hover:text-amber-300">← トップへ</Link>
          <LeagueAuthBar />
        </div>
        <h1 className="mt-4 text-2xl sm:text-3xl font-bold">マイナースポーツリーグ 大会一覧</h1>
        <p className="mt-2 text-sm text-gray-400">テーブルシャッフルボード・コーンホール・モルックの3競技を回る大会です。</p>
        {events === null
          ? <p className="mt-10 text-gray-400">大会の情報は準備中です。</p>
          : <LeagueIndexClient events={events} />}
      </main>
    </div>
  )
}
