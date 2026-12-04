import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import LeagueLive from '@/components/league/LeagueLive'
import { getLeagueEvent } from '@/lib/league/events'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ date: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { date } = await params
  const ev = await getLeagueEvent(date)
  return { title: ev ? `${ev.title} | 豊浦マイナースポーツリーグ` : '大会が見つかりません' }
}

// 大会ライブ（観客メニュー・#display プロジェクタ・#score 得点入力・#admin 本部）
export default async function LeagueEventPage({ params }: Props) {
  const { date } = await params
  const ev = await getLeagueEvent(date)
  if (!ev) notFound()
  return <LeagueLive eventId={ev.id} title={ev.title} />
}
