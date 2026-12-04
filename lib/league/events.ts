import { createPublicClient } from '@/lib/supabase/public'

export type LeagueEvent = {
  id: string
  slug: string
  event_date: string
  title: string
}

// 大会の一覧（新しい順）。テーブルがまだ無いときは null
export async function listLeagueEvents(): Promise<LeagueEvent[] | null> {
  const sb = createPublicClient()
  const { data, error } = await sb
    .from('league_events')
    .select('id, slug, event_date, title')
    .order('event_date', { ascending: false })
    .order('slug', { ascending: false })
  if (error) return null
  return data as LeagueEvent[]
}

export async function getLeagueEvent(slug: string): Promise<LeagueEvent | null> {
  if (!/^\d{4}-\d{2}-\d{2}(-\d+)?$/.test(slug)) return null
  const sb = createPublicClient()
  const { data, error } = await sb
    .from('league_events')
    .select('id, slug, event_date, title')
    .eq('slug', slug)
    .maybeSingle()
  if (error || !data) return null
  return data as LeagueEvent
}

const WEEK = ['日', '月', '火', '水', '木', '金', '土']
export function formatEventDate(d: string) {
  const [y, m, day] = d.split('-').map(Number)
  const w = WEEK[new Date(Date.UTC(y, m - 1, day)).getUTCDay()]
  return `${y}年${m}月${day}日（${w}）`
}
