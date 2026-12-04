import { getPlayerById } from '@/lib/queries/players'
import { getPlayerAllSinglesMatches, getPlayerDoublesMatches } from '@/lib/queries/matches'
import { getPlayerRankings, calcRanks, singlesTie } from '@/lib/queries/rankings'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import TournamentBadges from '@/components/ui/TournamentBadges'
import ShareCardButton from '@/components/ui/ShareCardButton'
import Link from 'next/link'
import { formatDateJST } from '@/lib/date'

const PER_PAGE = 10

export default async function PlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string; page?: string }>
}) {
  const { id } = await params
  const { tab, page } = await searchParams
  const activeTab = tab === 'doubles' ? 'doubles' : 'singles'
  const currentPage = Math.max(1, parseInt(page ?? '1'))

  const supabase = await createClient()

  const [player, matches, doublesMatches, allPlayers] = await Promise.all([
    getPlayerById(id),
    getPlayerAllSinglesMatches(id),
    getPlayerDoublesMatches(id),
    getPlayerRankings(),
  ])

  if (!player) notFound()

  // ランキング順位（同ポイント同順位・RP > HC > 試合数）
  const rankedPlayers = calcRanks(allPlayers, singlesTie)
  const currentRank = rankedPlayers.find(p => p.id === id)?.rank ?? rankedPlayers.length

  const { data: finalsParticipation } = await supabase
    .from('tournament_finals_matches')
    .select('*, tournament:tournaments(id, name, status)')
    .or(`player1_id.eq.${id},player2_id.eq.${id}`)
    .order('created_at', { ascending: false })

  // 参加大会の真の最大ラウンドを全参加者から取得
  const participatedTournamentIds = [...new Set(
    finalsParticipation?.map((m: any) => m.tournament?.id).filter(Boolean) ?? []
  )]
  const trueMaxRoundMap = new Map<string, number>()
  if (participatedTournamentIds.length > 0) {
    const { data: allRounds } = await supabase
      .from('tournament_finals_matches')
      .select('tournament_id, round')
      .in('tournament_id', participatedTournamentIds)
    allRounds?.forEach((m: any) => {
      const cur = trueMaxRoundMap.get(m.tournament_id) ?? 0
      trueMaxRoundMap.set(m.tournament_id, Math.max(cur, m.round))
    })
  }

  const tournamentMap = new Map<string, {
    id: string; name: string; status: string
    maxRound: number; isWinner: boolean; isRunnerUp: boolean
  }>()

  finalsParticipation?.forEach((m: any) => {
    const tid = m.tournament?.id
    if (!tid) return
    const existing = tournamentMap.get(tid)
    const maxRound = existing ? Math.max(existing.maxRound, m.round) : m.round
    const trueMaxRound = trueMaxRoundMap.get(tid) ?? 0
    const isWinner = m.winner_id === id
    // 優勝・準優勝は大会全体の最終ラウンド（決勝）のみ判定
    const isRunnerUp = !isWinner && m.winner_id !== null && m.round === trueMaxRound
    tournamentMap.set(tid, {
      id: tid, name: m.tournament?.name ?? '不明',
      status: m.tournament?.status ?? '', maxRound,
      isWinner: (existing?.isWinner ?? false) || (isWinner && m.round === trueMaxRound),
      isRunnerUp: (existing?.isRunnerUp ?? false) || isRunnerUp,
    })
  })

  const tournamentResults = Array.from(tournamentMap.values())

  // 全シングルス試合から勝敗を再計算
  const totalSinglesWins = matches.filter((m: any) => m.winner_id === player.id).length
  const totalSinglesLosses = matches.filter((m: any) => m.winner_id && m.winner_id !== player.id).length

  // ダブルス勝敗を再計算
  const totalDoublesWins = doublesMatches.filter((m: any) => {
    const isPair1 = m.pair1_player1_id === player.id || m.pair1_player2_id === player.id
    return (isPair1 && m.winner_pair === 1) || (!isPair1 && m.winner_pair === 2)
  }).length
  const totalDoublesLosses = doublesMatches.filter((m: any) => {
    const isPair1 = m.pair1_player1_id === player.id || m.pair1_player2_id === player.id
    return (isPair1 && m.winner_pair === 2) || (!isPair1 && m.winner_pair === 1)
  }).length

  const winRate = totalSinglesWins + totalSinglesLosses > 0
    ? Math.round((totalSinglesWins / (totalSinglesWins + totalSinglesLosses)) * 100) : 0
  const doublesWinRate = totalDoublesWins + totalDoublesLosses > 0
    ? Math.round((totalDoublesWins / (totalDoublesWins + totalDoublesLosses)) * 100) : 0





  const totalSinglesPages = Math.ceil(matches.length / PER_PAGE)
  const totalDoublesPages = Math.ceil(doublesMatches.length / PER_PAGE)
  const pagedMatches = matches.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE)
  const pagedDoubles = doublesMatches.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE)

  // パートナーとの通算成績を事前計算
  const partnerStatsMap = new Map<string, { wins: number; losses: number }>()
  doublesMatches.forEach((m: any) => {
    const isPair1 = m.pair1_player1_id === player.id || m.pair1_player2_id === player.id
    const partner = isPair1
      ? (m.pair1_player1_id === player.id ? m.pair1_player2 : m.pair1_player1)
      : (m.pair2_player1_id === player.id ? m.pair2_player2 : m.pair2_player1)
    if (!partner?.id) return
    const isWin = (isPair1 && m.winner_pair === 1) || (!isPair1 && m.winner_pair === 2)
    const prev = partnerStatsMap.get(partner.id) ?? { wins: 0, losses: 0 }
    partnerStatsMap.set(partner.id, {
      wins: prev.wins + (isWin ? 1 : 0),
      losses: prev.losses + (isWin ? 0 : 1),
    })
  })

  return (
    <div className="space-y-8 max-w-3xl mx-auto px-4 py-8">

      {/* プロフィール */}
      {(() => {
        const r = currentRank
        const rankTextClass = r === 1 ? 'text-yellow-300 neon-gold' : r === 2 ? 'text-gray-200 neon-silver' : r === 3 ? 'text-orange-300 neon-bronze' : 'text-purple-300 neon-purple'
        const rankSubColor  = r === 1 ? 'text-yellow-400' : r === 2 ? 'text-gray-400' : r === 3 ? 'text-orange-400' : 'text-purple-400'
        return (
          <div className="relative pt-16 px-5 pb-5 bg-purple-900/20 border border-purple-800/30 rounded-2xl">
            {/* 順位 — カード左上 */}
            <div className="absolute top-3 left-4 leading-none">
              <div className="relative inline-block">
                <span className={`text-5xl font-black leading-none ${rankTextClass}`}>{r}</span>
                <span className={`absolute bottom-0 -right-5 text-sm font-bold ${rankSubColor}`}>位</span>
              </div>
            </div>

            {/* メインフレックス */}
            <div className="flex items-start gap-4">
              {/* アバター（1位はクラウンをアバター上部に表示） */}
              <div className="flex-shrink-0 flex flex-col items-center">
                {r === 1 && <span className="text-2xl mb-0.5 leading-none">👑</span>}
                <div className="w-20 h-20 rounded-full bg-gray-800 border-2 border-purple-500 overflow-hidden flex items-center justify-center">
                  {player.avatar_url
                    ? <img src={player.avatar_url} className="w-full h-full object-cover" />
                    : <span className="text-3xl">👤</span>
                  }
                </div>
              </div>

              {/* 情報列 */}
              <div className="flex-1 min-w-0">
                {player.address && (
                  <p className="text-xs text-gray-500 mb-0.5 truncate">📍 {player.address}</p>
                )}
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-xl font-bold text-white truncate">{player.name}</h1>
                  <ShareCardButton playerId={player.id} playerName={player.name} />
                </div>
                <TournamentBadges
                  wins={player.tournament_wins ?? 0}
                  runnerUps={player.tournament_runner_ups ?? 0}
                  qualifications={player.tournament_qualifications ?? 0}
                  size="md"
                />

                {/* シングルス成績 */}
                <div className="mt-3">
                  <p className="text-xs text-gray-500 mb-1 flex items-center gap-1">
                    <img src="/shuffleboard-puck-blue.png" className="w-3 h-3 object-contain" />
                    シングルス
                  </p>
                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { label: 'RP',  val: player.rating,        color: 'text-purple-400' },
                      { label: 'HC',  val: player.hc ?? 36,      color: 'text-white' },
                      { label: '勝',  val: totalSinglesWins,      color: 'text-green-400' },
                      { label: '敗',  val: totalSinglesLosses,    color: 'text-red-400' },
                    ].map(({ label, val, color }) => (
                      <div key={label} className="text-center">
                        <p className={`text-base font-bold ${color}`}>{val}</p>
                        <p className="text-xs text-gray-500">{label}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-gray-500">勝率</span>
                      <span className="text-blue-400 font-semibold">{winRate}%</span>
                    </div>
                    <div className="w-full h-2 bg-gray-800 rounded-full overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-green-600 to-emerald-400 rounded-full" style={{ width: `${winRate}%` }} />
                    </div>
                  </div>
                </div>

                {/* ダブルス成績 */}
                <div className="mt-3">
                  <p className="text-xs text-gray-500 mb-1 flex items-center gap-1">
                    <img src="/shuffleboard-puck-red.png" className="w-3 h-3 object-contain" />
                    ダブルス
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { label: 'RP',  val: player.doubles_rating ?? 1000, color: 'text-purple-400' },
                      { label: '勝',  val: totalDoublesWins,               color: 'text-green-400' },
                      { label: '敗',  val: totalDoublesLosses,             color: 'text-red-400' },
                    ].map(({ label, val, color }) => (
                      <div key={label} className="text-center">
                        <p className={`text-base font-bold ${color}`}>{val}</p>
                        <p className="text-xs text-gray-500">{label}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2">
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-gray-500">勝率</span>
                      <span className="text-blue-400 font-semibold">{doublesWinRate}%</span>
                    </div>
                    <div className="w-full h-2 bg-gray-800 rounded-full overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-green-600 to-emerald-400 rounded-full" style={{ width: `${doublesWinRate}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* 大会戦績 */}
      {tournamentResults.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold text-gray-300 mb-4">🏆 大会戦績</h2>
          <div className="grid grid-cols-3 gap-3 mb-4">
            <div className="bg-purple-900/20 border border-purple-800/30 rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-yellow-100">{tournamentResults.length}</p>
              <p className="text-xs text-gray-400 mt-1">参加大会数</p>
            </div>
            <div className="bg-purple-900/20 border border-purple-800/30 rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-yellow-100">{player.tournament_wins ?? 0}</p>
              <p className="text-xs text-gray-400 mt-1">🥇 優勝</p>
            </div>
            <div className="bg-purple-900/20 border border-purple-800/30 rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-yellow-100">{player.tournament_runner_ups ?? 0}</p>
              <p className="text-xs text-gray-400 mt-1">🥈 準優勝</p>
            </div>
          </div>
          <div className="space-y-2">
            {tournamentResults.map(t => (
              <Link
                key={t.id}
                href={`/shufflers/tournaments/${t.id}`}
                className="flex items-center gap-3 p-3 bg-purple-900/20 border border-purple-800/30 rounded-xl hover:bg-purple-900/40 transition"
              >
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-white truncate">{t.name}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {t.isWinner ? '🥇 優勝' :
                     t.isRunnerUp ? '🥈 準優勝' :
                     '🎖️ 予選通過'}
                  </p>
                </div>
                <span className="text-xs text-purple-400">詳細 →</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 試合履歴タブ */}
      <section>
        <div className="flex gap-2 bg-black/20 rounded-lg p-1 mb-4">
          <Link
            href={`/shufflers/players/${id}?tab=singles&page=1`}
            className={`flex-1 py-2 rounded-md text-sm font-medium text-center transition flex items-center justify-center gap-1.5 ${
              activeTab === 'singles' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            <img src="/shuffleboard-puck-blue.png" className="w-4 h-4 object-contain" />
            シングルス ({matches.length})
          </Link>
          <Link
            href={`/shufflers/players/${id}?tab=doubles&page=1`}
            className={`flex-1 py-2 rounded-md text-sm font-medium text-center transition flex items-center justify-center gap-1.5 ${
              activeTab === 'doubles' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            <img src="/shuffleboard-puck-red.png" className="w-4 h-4 object-contain" />
            ダブルス ({doublesMatches.length})
          </Link>
        </div>

        {/* シングルス履歴 */}
        {activeTab === 'singles' && (
          <>
            {pagedMatches.length === 0 ? (
              <p className="text-gray-400 text-sm">試合がありません</p>
            ) : (
              <div className="space-y-2">
                {pagedMatches.map((match: any) => {
                  const isPlayer1 = match.player1_id === player.id
                  const opponent = isPlayer1 ? match.player2 : match.player1
                  const myScore = isPlayer1 ? match.score1 : match.score2
                  const oppScore = isPlayer1 ? match.score2 : match.score1
                  const isWin = match.winner_id === player.id
                  const ratingChange = isPlayer1 ? match.rating_change1 : match.rating_change2

                  return (
  <div key={match.id} className={`flex items-center gap-4 p-4 rounded-xl border-l-4 ${isWin ? 'border-green-500 bg-green-900/10' : 'border-red-500 bg-red-900/10'}`}>
                      <span className={`text-xs font-bold px-2 py-1 rounded flex-shrink-0 ${isWin ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'}`}>
                        {isWin ? '勝' : '負'}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-white">vs {opponent?.name ?? '不明'}</p>
                        <p className="text-xs text-gray-400">
                          {formatDateJST(match.played_at)}
                          {match.source === 'singles' && match.is_handicap && (
                            <span className="ml-1.5 text-amber-300 bg-amber-500/20 border border-amber-500/40 px-1.5 py-0.5 rounded">
                              ハンデ戦
                            </span>
                          )}
                          {match.tournament_name && (
                            <span className="ml-1.5 text-purple-400">
                              🏆 {match.tournament_name}
                              {match.source === 'qualifying' && ' 予選'}
                              {match.source === 'finals' && ' 本戦'}
                            </span>
                          )}
                        </p>
                      </div>
                      <span className="font-bold text-white">
                        {match.source === 'finals' && match.tournament_finals_sets?.length > 0
                          ? match.tournament_finals_sets
                              .sort((a: any, b: any) => a.set_number - b.set_number)
                              .map((s: any) => {
                                const my = isPlayer1 ? s.score1 : s.score2
                                const opp = isPlayer1 ? s.score2 : s.score1
                                return `${my}-${opp}`
                              })
                              .join(' / ')
                          : `${myScore} - ${oppScore}`
                        }
                      </span>
                      {ratingChange != null && (
                      <span className={`text-sm font-medium flex-shrink-0 ${
                        ratingChange > 0 && (match.bonus_points ?? 0) > 0
                          ? 'neon-bonus'
                          : ratingChange >= 0 ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {ratingChange >= 0 ? '+' : ''}{ratingChange}pt
                        {ratingChange > 0 && (match.bonus_points ?? 0) > 0 && <span className="text-xs ml-0.5">★</span>}
                      </span>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {totalSinglesPages > 1 && (
              <div className="flex items-center justify-center gap-3 mt-4">
                {currentPage > 1 && (
                  <Link href={`/shufflers/players/${id}?tab=singles&page=${currentPage - 1}`} className="px-4 py-2 bg-purple-900/30 border border-purple-800/30 rounded-lg text-sm text-purple-400 hover:bg-purple-900/50 transition">
                    ← 前へ
                  </Link>
                )}
                <span className="text-sm text-gray-400">{currentPage} / {totalSinglesPages}</span>
                {currentPage < totalSinglesPages && (
                  <Link href={`/shufflers/players/${id}?tab=singles&page=${currentPage + 1}`} className="px-4 py-2 bg-purple-900/30 border border-purple-800/30 rounded-lg text-sm text-purple-400 hover:bg-purple-900/50 transition">
                    次へ →
                  </Link>
                )}
              </div>
            )}
          </>
        )}

        {/* ダブルス履歴 */}
        {activeTab === 'doubles' && (
          <>
            {pagedDoubles.length === 0 ? (
              <p className="text-gray-400 text-sm">試合がありません</p>
            ) : (
              <div className="space-y-2">
                {pagedDoubles.map((match: any) => {
                  const isPair1 = match.pair1_player1_id === player.id || match.pair1_player2_id === player.id
                  const isWin = (isPair1 && match.winner_pair === 1) || (!isPair1 && match.winner_pair === 2)
                  const myScore = isPair1 ? match.score1 : match.score2
                  const oppScore = isPair1 ? match.score2 : match.score1
                  const partner = isPair1
                    ? (match.pair1_player1_id === player.id ? match.pair1_player2 : match.pair1_player1)
                    : (match.pair2_player1_id === player.id ? match.pair2_player2 : match.pair2_player1)
                  const opp1 = isPair1 ? match.pair2_player1 : match.pair1_player1
                  const opp2 = isPair1 ? match.pair2_player2 : match.pair1_player2
                  const ratingChange = isPair1 ? match.rating_change1 : match.rating_change2
                  const partnerId = partner?.id
                  const partnerStats = partnerId ? partnerStatsMap.get(partnerId) : null

                  return (
                    <div key={match.id} className={`flex items-center gap-4 p-4 rounded-xl border-l-4 ${isWin ? 'border-green-500 bg-green-900/10' : 'border-red-500 bg-red-900/10'}`}>
                      <span className={`text-xs font-bold px-2 py-1 rounded flex-shrink-0 ${isWin ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400'}`}>
                        {isWin ? '勝' : '負'}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-white">
                          vs {opp1?.name ?? '不明'} / {opp2?.name ?? '不明'}
                        </p>
                        <p className="text-xs mt-0.5">
                          <span className="text-yellow-400 font-semibold">
                            🤝 {partner?.name ?? '不明'}
                          </span>
                          {partnerStats && (
                            <span className="ml-1.5">
                              <span className="text-green-400">{partnerStats.wins}勝</span>
                              <span className="text-gray-500"> / </span>
                              <span className="text-red-400">{partnerStats.losses}敗</span>
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-gray-400">
                          {formatDateJST(match.played_at)}
                        </p>
                      </div>
                      <span className="font-bold text-white">{myScore} - {oppScore}</span>
                      {ratingChange != null && (
                      <span className={`text-sm font-medium flex-shrink-0 ${
                        ratingChange > 0 && (match.bonus_points ?? 0) > 0
                          ? 'neon-bonus'
                          : ratingChange >= 0 ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {ratingChange >= 0 ? '+' : ''}{ratingChange}pt
                        {ratingChange > 0 && (match.bonus_points ?? 0) > 0 && <span className="text-xs ml-0.5">★</span>}
                      </span>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {totalDoublesPages > 1 && (
              <div className="flex items-center justify-center gap-3 mt-4">
                {currentPage > 1 && (
                  <Link href={`/shufflers/players/${id}?tab=doubles&page=${currentPage - 1}`} className="px-4 py-2 bg-purple-900/30 border border-purple-800/30 rounded-lg text-sm text-purple-400 hover:bg-purple-900/50 transition">
                    ← 前へ
                  </Link>
                )}
                <span className="text-sm text-gray-400">{currentPage} / {totalDoublesPages}</span>
                {currentPage < totalDoublesPages && (
                  <Link href={`/shufflers/players/${id}?tab=doubles&page=${currentPage + 1}`} className="px-4 py-2 bg-purple-900/30 border border-purple-800/30 rounded-lg text-sm text-purple-400 hover:bg-purple-900/50 transition">
                    次へ →
                  </Link>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
