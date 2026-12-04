'use client'

import React, { useState, useRef } from 'react'
import Link from 'next/link'
import { jstParts } from '@/lib/date'

type Player = { id: string; name: string; avatar_url: string | null; hc?: number; rating?: number; is_active?: boolean }
type BlockPlayer = { id: string; block_id: string; player_id: string; is_default: boolean; player: Player; partner?: Player | null }
type Block = { id: string; tournament_id: string; block_name: string; match_time_1: string | null; match_time_2: string | null; match_time_3: string | null; scores_finalized: boolean; tournament_block_players: BlockPlayer[] }
type QualifyingMatch = {
  id: string; block_id: string; player1_id: string; player2_id: string
  pair1_player2_id?: string | null; pair2_player2_id?: string | null
  score1: number | null; score2: number | null; winner_id: string | null
  mode: string; affects_ranking: boolean; scheduled_time: string | null
  player1: Player; player2: Player
  pair1_player2?: Player | null; pair2_player2?: Player | null
}
type FinalsSet = { id: string; match_id: string; set_number: number; score1: number; score2: number }
type FinalsMatch = {
  id: string; round: number; match_number: number
  player1_id: string | null; player2_id: string | null; winner_id: string | null
  pair1_player2_id?: string | null; pair2_player2_id?: string | null
  disadvantage_player_id: string | null; mode: string; scheduled_time: string | null
  player1: Player | null; player2: Player | null; winner: Player | null
  pair1_player2?: Player | null; pair2_player2?: Player | null
  tournament_finals_sets: FinalsSet[]
}
type Tournament = {
  id: string; name: string; status: string; format: string; description: string | null
  started_at: string | null; qualifying_start_time: string | null; finals_start_time: string | null
  bonus_points: number; notes: string | null; venue: string | null
  entry_fee: string | null; live_url: string | null
}
type Entry = { id: string; status: string; cancel_requested: boolean; preferred_dates: string | null; player: Player }

export default function TournamentDetailClient({
  tournament,
  blocks,
  qualifyingMatches,
  finalsMatches,
  rankings,
  isLoggedIn,
  currentPlayer,
  myEntry,
  entries,
}: {
  tournament: Tournament
  blocks: Block[]
  qualifyingMatches: QualifyingMatch[]
  finalsMatches: FinalsMatch[]
  rankings: { id: string; rank: number }[]
  isLoggedIn: boolean
  currentPlayer: { id: string; name: string; is_admin: boolean } | null
  myEntry: Entry | null
  entries: Entry[]
}) {
  const [tab, setTab] = useState<'qualifying' | 'finals'>('qualifying')
  const [popupPlayer, setPopupPlayer] = useState<Player & { hc?: number; rating?: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const rankMap = new Map(rankings.map(r => [r.id, r.rank]))
  const isDoubles = tournament.format === 'doubles'

  const isQualifyingDone = ['qualifying_done', 'finals', 'finished'].includes(tournament.status)
  const isFinished = tournament.status === 'finished'

  const calcBlockStandings = (block: Block) => {
    const blockMatches = qualifyingMatches.filter(m => m.block_id === block.id)
    return block.tournament_block_players.map(bp => {
      const wins = blockMatches.filter(m => m.winner_id === bp.player_id).length
      const losses = blockMatches.filter(m =>
        (m.player1_id === bp.player_id || m.player2_id === bp.player_id) &&
        m.winner_id && m.winner_id !== bp.player_id
      ).length
      const scoreFor = blockMatches.reduce((sum, m) => {
        if (m.player1_id === bp.player_id) return sum + (m.score1 ?? 0)
        if (m.player2_id === bp.player_id) return sum + (m.score2 ?? 0)
        return sum
      }, 0)
      const scoreAgainst = blockMatches.reduce((sum, m) => {
        if (m.player1_id === bp.player_id) return sum + (m.score2 ?? 0)
        if (m.player2_id === bp.player_id) return sum + (m.score1 ?? 0)
        return sum
      }, 0)
      return {
        player: bp.player,
        partner: bp.partner ?? null,
        is_default: bp.is_default,
        wins, losses,
        scoreFor, scoreAgainst,
        diff: scoreFor - scoreAgainst,
      }
    }).sort((a, b) => b.wins - a.wins || b.diff - a.diff)
  }

  const maxRound = finalsMatches.length > 0
    ? Math.max(...finalsMatches.map(m => m.round))
    : 0

  const roundNames = ['1回戦', '2回戦', '3回戦', '準決勝', '決勝']
  const getRoundName = (r: number) => roundNames[r - 1] ?? `第${r}回戦`

  // 全本戦試合（Byeを除く）が完了している場合のみ優勝者を表示
  const allFinalsComplete = finalsMatches.length > 0 &&
    finalsMatches.filter(m => m.player2_id !== null).every(m => m.winner_id !== null)

  // 最終ラウンドが1試合のみ（決勝）の場合だけ優勝者を表示
  // 準決勝など複数試合がある場合は優勝者カードを出さない
  const maxRoundNonByeMatches = finalsMatches.filter(m => m.round === maxRound && m.player2_id !== null)
  const isActualFinal = maxRoundNonByeMatches.length === 1

  const champion = isFinished && allFinalsComplete && isActualFinal
    ? finalsMatches
        .filter(m => m.round === maxRound && m.winner)
        .sort((a, b) => b.match_number - a.match_number)[0]?.winner
    : null

  const finalMatch = finalsMatches
    .filter(m => m.round === maxRound)
    .sort((a, b) => b.match_number - a.match_number)[0]

  const runnerUp = isFinished && allFinalsComplete && isActualFinal && finalMatch
    ? (finalMatch.winner_id === finalMatch.player1_id ? finalMatch.player2 : finalMatch.player1)
    : null

  const roundsInFinals = Array.from(new Set(finalsMatches.map(m => m.round))).sort()

  const STATUS_LABELS: Record<string, string> = {
    open: '受付中',
    entry_closed: 'エントリー終了',
    qualifying: '予選中',
    qualifying_done: '予選完了',
    finals: '本戦中',
    finished: '終了',
  }

  const STATUS_COLORS: Record<string, string> = {
    open: 'bg-green-900/50 text-green-400',
    entry_closed: 'bg-yellow-900/50 text-yellow-400',
    qualifying: 'bg-blue-900/50 text-blue-400',
    qualifying_done: 'bg-purple-900/50 text-purple-400',
    finals: 'bg-red-900/50 text-red-400',
    finished: 'bg-gray-700 text-gray-400',
  }

  return (
    <div className="min-h-screen bg-transparent text-white px-4 py-8">
      <div className="max-w-4xl mx-auto space-y-8">

        {/* ヘッダー */}
        <div>
          <Link href="/shufflers/tournaments" className="text-sm text-gray-400 hover:text-white mb-2 inline-block">
            ← 大会一覧
          </Link>
          <h1 className="text-2xl font-bold text-yellow-100">{tournament.name}</h1>
          {/* 大会詳細 */}
          {(() => {
            const weekdays = ['日', '月', '火', '水', '木', '金', '土']
            const dp = tournament.started_at ? jstParts(tournament.started_at) : null
            const dateStr = dp
              ? `${dp.year}年${dp.month}月${dp.day}日（${weekdays[dp.weekday]}曜日）`
              : null

            const hasTime = tournament.qualifying_start_time || tournament.finals_start_time
            const timeStr = [
              tournament.qualifying_start_time ? `予選リーグ ${tournament.qualifying_start_time}から` : null,
              tournament.finals_start_time ? `決勝トーナメント ${tournament.finals_start_time}から予定` : null,
            ].filter(Boolean).join(' / ')

            const rows: { label: string; value: React.ReactNode }[] = []
            if (dateStr) rows.push({ label: '開催日', value: dateStr })
            if (tournament.venue) rows.push({ label: '会場', value: tournament.venue })
            if (hasTime) rows.push({
              label: '時間',
              value: (
                <>
                  <span>{timeStr}</span>
                  <span className="block text-xs text-gray-400 mt-0.5">（組み合わせ後、自分の試合時間までに集合）</span>
                </>
              ),
            })
            rows.push({ label: '試合形式', value: '予選リーグ・決勝トーナメント　15ポイント先取' })
            rows.push({
              label: 'ボーナス',
              value: (tournament.bonus_points ?? 0) > 0
                ? `${tournament.bonus_points}%（勝利RPに対して）`
                : 'なし',
            })
            rows.push({ label: '参加料', value: tournament.entry_fee ?? '無料' })
            if (tournament.live_url) rows.push({
              label: 'ライブ中継',
              value: (
                <a href={tournament.live_url} target="_blank" rel="noopener noreferrer"
                  className="text-purple-400 hover:text-purple-300 underline break-all">
                  {tournament.live_url}
                </a>
              ),
            })
            if (tournament.notes) rows.push({ label: 'その他', value: tournament.notes })
            if (tournament.description) rows.push({ label: '説明', value: tournament.description })

            return (
              <dl className="mt-3 space-y-1.5 text-sm">
                {rows.map(({ label, value }) => (
                  <div key={label} className="flex gap-2">
                    <dt className="text-gray-500 flex-shrink-0 w-20 text-right">{label}：</dt>
                    <dd className="text-gray-200 flex-1">{value}</dd>
                  </div>
                ))}
              </dl>
            )
          })()}
          <span className={`inline-block mt-2 text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[tournament.status] ?? 'bg-gray-700 text-gray-400'}`}>
            {STATUS_LABELS[tournament.status] ?? tournament.status}
          </span>
        </div>


        {/* エントリーセクション */}
        {(tournament.status === 'open' || tournament.status === 'entry_closed') && (
          <div className="bg-purple-900/20 border border-purple-800/30 rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-gray-300">📋 エントリー</h2>

            {/* 自分のエントリー状況 */}
            {isLoggedIn && currentPlayer && (
              <div>
                {myEntry ? (
                  <div className={`p-3 rounded-xl border text-sm ${
                    myEntry.cancel_requested ? 'bg-red-900/20 border-red-700/30 text-red-400' :
                    'bg-green-900/20 border-green-700/30 text-green-400'
                  }`}>
                    {myEntry.cancel_requested ? '⚠️ キャンセル申請中' : '✅ エントリー済み'}
                  </div>
                ) : tournament.status === 'open' ? (
                  <Link
                    href={`/shufflers/tournaments/${tournament.id}/entry`}
                    className="block w-full text-center py-2 bg-purple-600 hover:bg-purple-700 rounded-lg text-sm font-medium transition"
                  >
                    エントリーする
                  </Link>
                ) : (
                  <p className="text-sm text-yellow-400">エントリー受付は終了しました</p>
                )}
              </div>
            )}

            {/* 未ログイン時 */}
            {!isLoggedIn && (
              <div className="p-3 bg-blue-900/20 border border-blue-700/30 rounded-xl space-y-2">
                <p className="text-sm text-blue-300">エントリーするにはログインが必要です</p>
                <div className="flex gap-2">
                  <Link
                    href="/login"
                    className="flex-1 text-center py-1.5 bg-purple-600 hover:bg-purple-700 rounded-lg text-xs font-medium transition"
                  >
                    ログイン
                  </Link>
                  <Link
                    href="/register"
                    className="flex-1 text-center py-1.5 bg-gray-700 hover:bg-gray-600 rounded-lg text-xs font-medium text-gray-300 transition"
                  >
                    新規登録
                  </Link>
                </div>
              </div>
            )}

            {/* エントリー済みプレーヤー一覧 */}
            {entries.length > 0 && (
              <div>
                <p className="text-xs text-gray-400 mb-2">エントリー済み {entries.filter(e => !e.cancel_requested).length}名</p>
                <div className="space-y-1">
                  {entries.filter(e => !e.cancel_requested).map(entry => {
                    const inner = <>
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-gray-800 flex-shrink-0">
                        {entry.player.avatar_url
                          ? <img src={entry.player.avatar_url} className="w-full h-full object-cover" />
                          : <span className="text-sm flex items-center justify-center h-full">👤</span>
                        }
                      </div>
                      <span className="text-sm text-white">{entry.player.name}</span>
                      {entry.preferred_dates && (
                        <span className="text-xs text-gray-500 truncate">{entry.preferred_dates}</span>
                      )}
                    </>
                    return entry.player.is_active !== false
                      ? <Link key={entry.id} href={`/shufflers/players/${entry.player.id}`} className="flex items-center gap-3 p-2 bg-black/20 rounded-lg hover:bg-purple-900/30 transition">{inner}</Link>
                      : <div key={entry.id} className="flex items-center gap-3 p-2 bg-black/20 rounded-lg">{inner}</div>
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 優勝者（終了後のみ表示） */}
{champion && (
  <div className="p-6 bg-gradient-to-r from-yellow-900/40 to-yellow-700/20 border-2 border-yellow-400 rounded-2xl text-center">
    <p className="text-yellow-400 text-sm font-bold mb-3">👑 優勝者</p>
    <div className="flex flex-col items-center gap-3">
      {champion.avatar_url && (
        <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-yellow-400 avatar-glow mx-auto">
          <img src={champion.avatar_url} className="w-full h-full object-cover" />
        </div>
      )}
      <p className="text-3xl font-bold text-yellow-100">
        {champion.name}
        {isDoubles && (() => {
          const fm = finalsMatches.find(m => m.round === maxRound && m.winner_id !== null)
          const partner = fm?.winner_id === fm?.player1_id ? fm?.pair1_player2 : fm?.pair2_player2
          return partner ? <span className="block text-xl font-semibold opacity-80">& {partner.name}</span> : null
        })()}
      </p>
      <div className="flex gap-4 mt-2">
        <div className="flex flex-col items-center px-4 py-2 rounded-xl bg-purple-900/60 border border-purple-500/40">
          <span className="text-xs text-gray-400 mb-1">ランキングポイント</span>
          <span className="text-2xl font-bold text-yellow-100">{champion.rating ?? '-'}</span>
        </div>
        <div className="flex flex-col items-center px-4 py-2 rounded-xl bg-blue-900/60 border border-blue-500/40">
          <span className="text-xs text-gray-400 mb-1">ハンディキャップ</span>
          <span className="text-2xl font-bold text-yellow-100">{champion.hc ?? '-'}</span>
        </div>
        <div className="flex flex-col items-center px-4 py-2 rounded-xl bg-yellow-900/60 border border-yellow-500/40">
          <span className="text-xs text-gray-400 mb-1">現在順位</span>
          <span className="text-2xl font-bold text-yellow-100">
            {rankMap.get(champion.id) ? `第${rankMap.get(champion.id)}位` : '-'}
          </span>
        </div>
      </div>
    </div>
  </div>
)}
{/* 準優勝者 */}
{runnerUp && (
  <div className="p-4 bg-gray-900/40 border border-gray-600/40 rounded-2xl text-center">
    <p className="text-gray-400 text-sm font-bold mb-2">🥈 準優勝</p>
    <div className="flex items-center justify-center gap-3">
      {runnerUp.avatar_url && (
        <img src={runnerUp.avatar_url} className="w-12 h-12 rounded-full border-2 border-gray-400 object-cover" />
      )}
      <p className="text-xl font-bold text-gray-200">
        {runnerUp.name}
        {isDoubles && (() => {
          const fm = finalMatch
          const partner = fm?.winner_id === fm?.player1_id ? fm?.pair2_player2 : fm?.pair1_player2
          return partner ? <span className="block text-sm font-normal opacity-80">& {partner.name}</span> : null
        })()}
      </p>
    </div>
  </div>
)}
        {/* タブ */}
        <div className="flex gap-2 bg-black/20 rounded-lg p-1">
          <button
            onClick={() => setTab('qualifying')}
            className={`flex-1 py-2 rounded-md text-sm font-medium transition ${tab === 'qualifying' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'}`}
          >
            予選
          </button>
          <button
            onClick={() => setTab('finals')}
            className={`flex-1 py-2 rounded-md text-sm font-medium transition ${
              tab === 'finals'
                ? 'bg-purple-600 text-white'
                : tab === 'qualifying' && isQualifyingDone
                  ? 'neon-finals-tab'
                  : 'text-gray-400 hover:text-white'
            }`}
          >
            {tab === 'qualifying' && isQualifyingDone ? '✨ 本戦' : '本戦'}
          </button>
        </div>

        {/* 予選タブ */}
        {tab === 'qualifying' && (
          <div className="space-y-8">
            {blocks.length === 0 ? (
              <p className="text-gray-400 text-sm">予選ブロックがありません</p>
            ) : (
              blocks.map(block => {
                const standings = calcBlockStandings(block)
                const blockMatches = qualifyingMatches.filter(m => m.block_id === block.id)

                return (
                  <div key={block.id} className="bg-purple-900/20 border border-purple-800/30 rounded-2xl p-5 space-y-5">
                    <h2 className="text-lg font-bold text-yellow-100">ブロック {block.block_name}</h2>
{(block.match_time_1 || block.match_time_2 || block.match_time_3) && (
  <div className="flex flex-wrap gap-2">
    {[block.match_time_1, block.match_time_2, block.match_time_3].map((t, i) => t ? (
      <span key={i} className="text-xs px-2 py-1 rounded-full bg-blue-900/40 border border-blue-700/30 text-blue-300">
        ⏰ 第{i + 1}試合 {t}
      </span>
    ) : null)}
  </div>
)}
                    {/* 決勝トーナメント進出バナー */}
                    {block.scores_finalized && (() => {
                      const winner = standings.find(s => !s.is_default)
                      if (!winner) return null
                      return (
                        <div className="relative overflow-hidden rounded-2xl border border-yellow-400/40 bg-gradient-to-br from-[#1a0a00] via-[#2a1000] to-[#0d0521] p-5 text-center">
                          {/* 背景グロー */}
                          <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse 80% 70% at 50% 0%, rgba(251,191,36,0.18) 0%, transparent 70%)' }} />
                          <p className="text-xs font-bold tracking-[0.25em] text-yellow-400/70 uppercase mb-3">Block {block.block_name} Winner</p>
                          {/* アバター */}
                          <div className="flex justify-center mb-3">
                            <div className="w-20 h-20 rounded-full overflow-hidden border-4 border-yellow-400 avatar-glow flex-shrink-0">
                              {winner.player.avatar_url
                                ? <img src={winner.player.avatar_url} className="w-full h-full object-cover" alt={winner.player.name} />
                                : <span className="flex items-center justify-center h-full text-3xl bg-gray-800">👤</span>
                              }
                            </div>
                          </div>
                          {/* プレーヤー名 */}
                          <p className="text-2xl font-extrabold text-amber-100 neon-gold mb-2">
                            {winner.player.name}
                            {isDoubles && winner.partner && <span className="text-lg"> & {winner.partner.name}</span>}
                          </p>
                          {/* 進出テキスト */}
                          <p className="text-lg font-extrabold tracking-widest neon-gold">🏆 決勝トーナメント進出！</p>
                        </div>
                      )
                    })()}

                    {/* 順位表 */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-gray-400 border-b border-purple-800/30">
                            <th className="text-left py-2 pr-3">順位</th>
                            <th className="text-left py-2 pr-3">プレーヤー</th>
                            <th className="text-center py-2 pr-3">HC</th>
                            <th className="text-center py-2 pr-3">勝</th>
                            <th className="text-center py-2 pr-3">敗</th>
                            <th className="text-center py-2 pr-3">得点</th>
                            <th className="text-center py-2 pr-3">失点</th>
                            <th className="text-center py-2">差</th>
                          </tr>
                        </thead>
                        <tbody>
                         {standings.filter(s => !s.is_default).map((s, idx) => (
                            <tr key={s.player.id} className={`border-b border-purple-800/20 ${idx === 0 && !s.is_default && isQualifyingDone ? 'bg-yellow-900/10' : ''}`}>
                              <td className="py-2 pr-3">
  {block.scores_finalized ? (
    <span className={`font-bold ${idx === 0 && isQualifyingDone ? 'text-yellow-400' : 'text-gray-400'}`}>
      {idx + 1}{idx === 0 && !s.is_default && isQualifyingDone ? ' 👑' : ''}
    </span>
  ) : (
    <span className="text-gray-600 font-bold">－</span>
  )}
</td>
                              <td className="py-2 pr-3">
                                <button
                                  onClick={() => setPopupPlayer(s.player)}
                                  className="flex items-center gap-2 hover:opacity-80 transition text-left"
                                >
                                  {s.player.avatar_url ? (
                                    idx === 0 && block.scores_finalized && !s.is_default ? (
                                      <div className="w-7 h-7 rounded-full overflow-hidden avatar-glow flex-shrink-0">
                                        <img src={s.player.avatar_url} className="w-full h-full object-cover" />
                                      </div>
                                    ) : (
                                      <img src={s.player.avatar_url} className="w-7 h-7 rounded-full object-cover" />
                                    )
                                  ) : null}
                                  <span className={`underline decoration-dotted ${s.is_default ? 'text-gray-500' : 'text-white'}`}>
                                    {s.player.name}
                                    {isDoubles && s.partner && <span className="text-gray-300"> & {s.partner.name}</span>}
                                  </span>
                                </button>
                              </td>
                              <td className="text-center py-2 pr-3 text-gray-300">{s.player.hc ?? '-'}</td>
                              <td className="text-center py-2 pr-3 text-green-400 font-bold">{s.wins}</td>
                              <td className="text-center py-2 pr-3 text-red-400">{s.losses}</td>
                              <td className="text-center py-2 pr-3">{s.scoreFor}</td>
                              <td className="text-center py-2 pr-3">{s.scoreAgainst}</td>
                              <td className="text-center py-2">
                                <span className={s.diff >= 0 ? 'text-green-400' : 'text-red-400'}>
                                  {s.diff >= 0 ? '+' : ''}{s.diff}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* 試合結果 */}
                    {blockMatches.length > 0 && (
                      <div>
                        <h3 className="text-sm font-semibold text-gray-400 mb-2">試合結果</h3>
                        <div className="space-y-1">
                          {blockMatches.map((m, idx) => {
  const isDefault = block.tournament_block_players.some(
    bp => bp.is_default && (bp.player_id === m.player1_id || bp.player_id === m.player2_id)
  )
  const realMatchNumber = blockMatches
    .slice(0, idx)
    .filter(bm => !block.tournament_block_players.some(
      bp => bp.is_default && (bp.player_id === bm.player1_id || bp.player_id === bm.player2_id)
    )).length + 1

  const times = [block.match_time_1, block.match_time_2, block.match_time_3]
  const matchTime = !isDefault ? times[realMatchNumber - 1] : null

  return (
    <div key={m.id} className="flex flex-col gap-1 p-2 bg-black/20 rounded-lg text-sm">
      {!isDefault && (
        <span className="text-xs text-blue-300">
          第{realMatchNumber}試合{matchTime ? `　${matchTime}開始` : ''}
        </span>
      )}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setPopupPlayer(m.player1)}
          className={`flex-1 text-right hover:opacity-80 ${m.winner_id === m.player1_id ? 'text-white font-bold' : 'text-gray-400'}`}
        >
          {m.player1.name}
          {isDoubles && m.pair1_player2 && <span className="block text-xs opacity-70">& {m.pair1_player2.name}</span>}
        </button>
        <span className="text-white font-bold flex-shrink-0">
          {m.mode === 'walkover' ? 'W/O' : m.winner_id ? `${m.score1} - ${m.score2}` : '-'}
        </span>
        <button
          onClick={() => setPopupPlayer(m.player2)}
          className={`flex-1 hover:opacity-80 ${m.winner_id === m.player2_id ? 'text-white font-bold' : 'text-gray-400'}`}
        >
          {m.player2.name}
          {isDoubles && m.pair2_player2 && <span className="block text-xs opacity-70">& {m.pair2_player2.name}</span>}
        </button>
        {m.mode !== 'normal' && (
          <span className="text-xs text-yellow-400 flex-shrink-0">
            {m.mode === 'walkover' ? '不戦勝' : '棄権'}
          </span>
        )}
      </div>
    </div>
  )
})}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}

       {/* 本戦タブ */}
        {tab === 'finals' && (
          <div className="space-y-6">
            {finalsMatches.length === 0 ? (
              <p className="text-gray-400 text-sm">本戦の試合がありません</p>
            ) : (
              <>
                <div
                  ref={scrollRef}
                  className="overflow-x-auto pb-4"
                >
                  {(() => {
                    const CARD_W = 240
                    const CARD_H = 160
                    const GAP_Y = 16
                    const COL_GAP = 60
                    const HEADER_H = 36
                    const firstRoundCount = finalsMatches.filter(m => m.round === roundsInFinals[0]).length
                    const totalHeight = firstRoundCount * CARD_H + (firstRoundCount - 1) * GAP_Y
                    const colCount = roundsInFinals.length + (champion ? 1 : 0)
                    const totalWidth = colCount * CARD_W + (colCount - 1) * COL_GAP

                    // 各ラウンドの試合のY座標を計算
                    const getMatchPositions = (roundIdx: number, matchCount: number): number[] => {
                      if (roundIdx === 0) {
                        return Array.from({ length: matchCount }, (_, i) => i * (CARD_H + GAP_Y))
                      }
                      const prevPositions = getMatchPositions(
                        roundIdx - 1,
                        finalsMatches.filter(m => m.round === roundsInFinals[roundIdx - 1]).length
                      )
                      // 次ラウンドの各試合は、前ラウンドの対応する2試合の中間
                      return Array.from({ length: matchCount }, (_, i) => {
                        const top = prevPositions[i * 2] ?? prevPositions[prevPositions.length - 1] ?? 0
                        const bottom = prevPositions[i * 2 + 1] ?? top
                        return (top + bottom) / 2
                      })
                    }

                    return (
                      <div className="relative" style={{ width: totalWidth, minHeight: totalHeight + HEADER_H }}>
                        {/* SVGブラケット線 */}
                        <svg
                          className="absolute inset-0 pointer-events-none"
                          width={totalWidth}
                          height={totalHeight + HEADER_H}
                          style={{ zIndex: 0 }}
                        >
                          {roundsInFinals.map((r, roundIdx) => {
                            if (roundIdx === 0) return null
                            const prevRound = roundsInFinals[roundIdx - 1]
                            const prevMatches = finalsMatches.filter(m => m.round === prevRound).sort((a, b) => a.match_number - b.match_number)
                            const currMatches = finalsMatches.filter(m => m.round === r).sort((a, b) => a.match_number - b.match_number)
                            const prevPositions = getMatchPositions(roundIdx - 1, prevMatches.length)
                            const currPositions = getMatchPositions(roundIdx, currMatches.length)
                            const prevX = (roundIdx - 1) * (CARD_W + COL_GAP)
                            const currX = roundIdx * (CARD_W + COL_GAP)

                            return currMatches.map((_, mi) => {
                              const topIdx = mi * 2
                              const bottomIdx = mi * 2 + 1
                              if (topIdx >= prevPositions.length) return null
                              const y1 = HEADER_H + prevPositions[topIdx] + CARD_H / 2
                              const y2 = bottomIdx < prevPositions.length
                                ? HEADER_H + prevPositions[bottomIdx] + CARD_H / 2
                                : y1
                              const yMid = HEADER_H + currPositions[mi] + CARD_H / 2
                              const xRight = prevX + CARD_W
                              const xLeft = currX
                              const xMidPoint = xRight + (xLeft - xRight) / 2

                              return (
                                <g key={`connector-${roundIdx}-${mi}`}>
                                  {/* 上の試合から右へ */}
                                  <line x1={xRight} y1={y1} x2={xMidPoint} y2={y1} stroke="rgba(168,85,247,0.4)" strokeWidth={2} />
                                  {/* 下の試合から右へ */}
                                  {bottomIdx < prevPositions.length && (
                                    <line x1={xRight} y1={y2} x2={xMidPoint} y2={y2} stroke="rgba(168,85,247,0.4)" strokeWidth={2} />
                                  )}
                                  {/* 縦線 */}
                                  <line x1={xMidPoint} y1={y1} x2={xMidPoint} y2={y2} stroke="rgba(168,85,247,0.4)" strokeWidth={2} />
                                  {/* 中間から次の試合へ */}
                                  <line x1={xMidPoint} y1={yMid} x2={xLeft} y2={yMid} stroke="rgba(168,85,247,0.4)" strokeWidth={2} />
                                </g>
                              )
                            })
                          })}
                          {/* 最終ラウンドから優勝者カードへの線 */}
                          {champion && (() => {
                            const lastRoundIdx = roundsInFinals.length - 1
                            const lastMatches = finalsMatches.filter(m => m.round === roundsInFinals[lastRoundIdx])
                            const lastPositions = getMatchPositions(lastRoundIdx, lastMatches.length)
                            const yMid = HEADER_H + (lastPositions[0] ?? 0) + CARD_H / 2
                            const xRight = lastRoundIdx * (CARD_W + COL_GAP) + CARD_W
                            const xLeft = (lastRoundIdx + 1) * (CARD_W + COL_GAP)
                            return (
                              <line x1={xRight} y1={yMid} x2={xLeft} y2={yMid} stroke="rgba(234,179,8,0.5)" strokeWidth={2} />
                            )
                          })()}
                        </svg>

                        {/* ラウンドカラム */}
                        {roundsInFinals.map((r, roundIdx) => {
                          const roundMatches = finalsMatches
                            .filter(m => m.round === r)
                            .sort((a, b) => a.match_number - b.match_number)
                          const positions = getMatchPositions(roundIdx, roundMatches.length)
                          const xOffset = roundIdx * (CARD_W + COL_GAP)

                          return (
                            <div key={r}>
                              {/* ラウンド名 */}
                              <div className="absolute text-base font-bold text-yellow-100 text-center" style={{
                                left: xOffset,
                                top: 0,
                                width: CARD_W,
                              }}>
                                {getRoundName(r)}
                              </div>
                              {/* 試合カード */}
                              {roundMatches.map((match, matchIdx) => (
                                <div
                                  key={match.id}
                                  className="absolute"
                                  style={{
                                    left: xOffset,
                                    top: HEADER_H + positions[matchIdx],
                                    width: CARD_W,
                                  }}
                                >
                                  <div className="p-4 bg-purple-900/20 border border-purple-800/30 rounded-xl">
                                    {/* 開始時間 */}
                                    {match.scheduled_time && (
                                      <p className="text-[11px] text-blue-300 mb-2 text-center">⏰ {match.scheduled_time}</p>
                                    )}
                                    {/* Player1 */}
                                    <div className={`flex items-center gap-3 p-2 rounded-lg mb-2 ${isFinished && match.winner_id === match.player1_id ? 'bg-green-900/30 border border-green-700/30' : ''}`}>
                                      {match.player1?.avatar_url && (
                                        <div className={`w-8 h-8 rounded-full overflow-hidden flex-shrink-0 ${match.winner_id === match.player1_id ? 'border-2 border-green-500 avatar-glow-win' : ''}`}>
                                          <img src={match.player1.avatar_url} className="w-full h-full object-cover" />
                                        </div>
                                      )}
                                      <div className="flex-1 min-w-0">
                                        <button
                                          onClick={() => match.player1 && setPopupPlayer(match.player1)}
                                          className={`text-sm font-semibold truncate underline decoration-dotted hover:opacity-80 ${isFinished && match.winner_id === match.player1_id ? 'text-white' : 'text-gray-400'}`}
                                        >
                                          {match.player1?.name ?? '未定'}
                                          {isDoubles && match.pair1_player2 && <span className="block text-xs font-normal opacity-70">& {match.pair1_player2.name}</span>}
                                        </button>
                                        {match.disadvantage_player_id === match.player1_id && (
                                          <p className="text-[10px] text-orange-400">1勝ディスアドバンテージ</p>
                                        )}
                                        {match.disadvantage_player_id && match.disadvantage_player_id !== match.player1_id && match.player1_id && (
                                          <p className="text-[10px] text-blue-400">1勝アドバンテージ</p>
                                        )}
                                      </div>
                                      {isFinished && match.winner_id === match.player1_id && (
                                        <span className="text-yellow-400 text-sm">👑</span>
                                      )}
                                    </div>
                                    {/* セットスコア */}
                                    {match.tournament_finals_sets.length > 0 && (
                                      <div className="flex justify-center gap-2 my-2">
                                        {match.tournament_finals_sets
                                          .sort((a, b) => a.set_number - b.set_number)
                                          .map(s => (
                                            <div key={s.id} className="text-center">
                                              <p className="text-[10px] text-gray-500">第{s.set_number}</p>
                                              <p className="text-xs font-bold text-white">{s.score1}-{s.score2}</p>
                                            </div>
                                          ))}
                                      </div>
                                    )}
                                    {match.mode === 'forfeit' && (
                                      <p className="text-center text-xs text-red-400 my-2">棄権</p>
                                    )}
                                    {match.mode === 'walkover' && (
                                      <p className="text-center text-xs text-yellow-400 my-2">不戦勝</p>
                                    )}
                                    {/* Player2 */}
                                    {match.player2_id === null ? (
                                      <div className="flex items-center gap-3 p-2 rounded-lg">
                                        <span className="text-xs text-blue-400 italic">不戦通過</span>
                                      </div>
                                    ) : (
                                    <div className={`flex items-center gap-3 p-2 rounded-lg ${isFinished && match.winner_id === match.player2_id ? 'bg-green-900/30 border border-green-700/30' : ''}`}>
                                      {match.player2?.avatar_url && (
                                        <div className={`w-8 h-8 rounded-full overflow-hidden flex-shrink-0 ${match.winner_id === match.player2_id ? 'border-2 border-green-500 avatar-glow-win' : ''}`}>
                                          <img src={match.player2.avatar_url} className="w-full h-full object-cover" />
                                        </div>
                                      )}
                                      <div className="flex-1 min-w-0">
                                        <button
                                          onClick={() => match.player2 && setPopupPlayer(match.player2)}
                                          className={`text-sm font-semibold truncate underline decoration-dotted hover:opacity-80 ${isFinished && match.winner_id === match.player2_id ? 'text-white' : 'text-gray-400'}`}
                                        >
                                          {match.player2?.name ?? '未定'}
                                          {isDoubles && match.pair2_player2 && <span className="block text-xs font-normal opacity-70">& {match.pair2_player2.name}</span>}
                                        </button>
                                        {match.disadvantage_player_id === match.player2_id && (
                                          <p className="text-[10px] text-orange-400">1勝ディスアドバンテージ</p>
                                        )}
                                        {match.disadvantage_player_id && match.disadvantage_player_id !== match.player2_id && match.player2_id && (
                                          <p className="text-[10px] text-blue-400">1勝アドバンテージ</p>
                                        )}
                                      </div>
                                      {isFinished && match.winner_id === match.player2_id && (
                                        <span className="text-yellow-400 text-sm">👑</span>
                                      )}
                                    </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )
                        })}

                        {/* 優勝者カード */}
                        {champion && (() => {
                          const champRoundIdx = roundsInFinals.length
                          const xOffset = champRoundIdx * (CARD_W + COL_GAP)
                          const lastRoundIdx = roundsInFinals.length - 1
                          const lastPositions = getMatchPositions(lastRoundIdx, finalsMatches.filter(m => m.round === roundsInFinals[lastRoundIdx]).length)
                          const yCenter = HEADER_H + (lastPositions[0] ?? 0)

                          return (
                            <div className="absolute" style={{ left: xOffset, top: yCenter - 40, width: CARD_W }}>
                              <div className="p-6 bg-gradient-to-b from-yellow-900/40 to-yellow-700/20 border-2 border-yellow-400 rounded-2xl text-center">
                                <p className="text-yellow-400 font-bold mb-3">👑 優勝</p>
                                {champion.avatar_url && (
                                  <div className="w-20 h-20 rounded-full overflow-hidden border-4 border-yellow-400 avatar-glow mx-auto mb-3">
                                    <img src={champion.avatar_url} className="w-full h-full object-cover" />
                                  </div>
                                )}
                                <p className="text-xl font-bold text-yellow-100 mb-2">
                                  {champion.name}
                                  {isDoubles && (() => {
                                    const fm = finalsMatches.find(m => m.round === maxRound && m.winner_id !== null)
                                    const partner = fm?.winner_id === fm?.player1_id ? fm?.pair1_player2 : fm?.pair2_player2
                                    return partner ? <span className="block text-sm font-normal opacity-80">& {partner.name}</span> : null
                                  })()}
                                </p>
                                <div className="flex flex-col gap-1">
                                  <span className="text-xs px-2 py-0.5 rounded-full bg-purple-900/60 border border-purple-500/40 text-yellow-100">RP {champion.rating ?? '-'}</span>
                                  <span className="text-xs px-2 py-0.5 rounded-full bg-blue-900/60 border border-blue-500/40 text-yellow-100">HC {champion.hc ?? '-'}</span>
                                  <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-900/60 border border-yellow-500/40 text-yellow-100">#{rankMap.get(champion.id) ?? '-'}</span>
                                </div>
                              </div>
                            </div>
                          )
                        })()}
                      </div>
                    )
                  })()}
                </div>
                <p className="text-xs text-gray-500 text-center">← スワイプで各ラウンドを確認 →</p>
              </>
            )}
          </div>
        )}
      </div>
      {/* プレーヤーポップアップ */}
      {popupPlayer && (
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4"
          onClick={() => setPopupPlayer(null)}
        >
          <div
            className="bg-[#1e0f3a] border border-purple-800/50 rounded-2xl p-6 w-full max-w-xs space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-4">
              {popupPlayer.avatar_url && (
                <img src={popupPlayer.avatar_url} className="w-16 h-16 rounded-full border-2 border-purple-500 object-cover" />
              )}
              <div>
                <p className="font-bold text-white text-lg">{popupPlayer.name}</p>
                {popupPlayer.is_active !== false && (
                  <Link
                    href={`/shufflers/players/${popupPlayer.id}`}
                    className="text-xs text-purple-400 hover:text-purple-300"
                    onClick={() => setPopupPlayer(null)}
                  >
                    プロフィールを見る →
                  </Link>
                )}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="text-center p-2 bg-purple-900/40 rounded-xl">
                <p className="text-xs text-gray-400">RP</p>
                <p className="font-bold text-yellow-100">{popupPlayer.rating ?? '-'}</p>
              </div>
              <div className="text-center p-2 bg-blue-900/40 rounded-xl">
                <p className="text-xs text-gray-400">HC</p>
                <p className="font-bold text-yellow-100">{popupPlayer.hc ?? '-'}</p>
              </div>
              <div className="text-center p-2 bg-yellow-900/40 rounded-xl">
                <p className="text-xs text-gray-400">順位</p>
                <p className="font-bold text-yellow-100">#{rankMap.get(popupPlayer.id) ?? '-'}</p>
              </div>
            </div>
            <button
              onClick={() => setPopupPlayer(null)}
              className="w-full py-2 bg-gray-800 hover:bg-gray-700 rounded-xl text-sm text-gray-300 transition"
            >
              閉じる
            </button>
          </div>
        </div>
      )}
    </div>
  )
}