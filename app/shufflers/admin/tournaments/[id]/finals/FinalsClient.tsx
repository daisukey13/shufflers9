'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { calcElo } from '@/lib/elo'

type Player = { id: string; name: string; avatar_url: string | null }
type Qualifier = {
  block: { id: string; block_name: string }
  winner: { player_id: string; player: Player; partner_id?: string | null; partner?: Player | null; is_default: boolean }
  hasDefault: boolean
}
type FinalsSet = { id: string; match_id: string; set_number: number; score1: number; score2: number }
type FinalsMatch = {
  id: string; tournament_id: string; round: number; match_number: number
  player1_id: string | null; player2_id: string | null; winner_id: string | null
  pair1_player2_id: string | null; pair2_player2_id: string | null
  disadvantage_player_id: string | null; mode: string; scheduled_time: string | null
  player1: Player | null; player2: Player | null; winner: Player | null
  pair1_player2: Player | null; pair2_player2: Player | null
  tournament_finals_sets: FinalsSet[]
  rating_before1: number | null; rating_before2: number | null
  rating_change1: number | null; rating_change2: number | null
  wins_before1: number | null; wins_before2: number | null
  losses_before1: number | null; losses_before2: number | null
}
type Tournament = { id: string; name: string; status: string; format: string; bonus_points: number }

const NEXT_STATUS: Record<string, { status: string; label: string; color: string }> = {
  open: { status: 'entry_closed', label: 'エントリー締切', color: 'bg-yellow-600 hover:bg-yellow-700' },
  entry_closed: { status: 'qualifying', label: '予選開始', color: 'bg-blue-600 hover:bg-blue-700' },
  qualifying: { status: 'qualifying_done', label: '予選完了', color: 'bg-purple-600 hover:bg-purple-700' },
  qualifying_done: { status: 'finals', label: '決勝トーナメント開始', color: 'bg-orange-600 hover:bg-orange-700' },
  finals: { status: 'finished', label: '大会終了', color: 'bg-red-600 hover:bg-red-700' },
}

const timeOptions = (() => {
  const options: string[] = []
  for (let h = 8; h <= 20; h++) {
    for (let m = 0; m < 60; m += 5) {
      options.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`)
    }
  }
  return options
})()

export default function FinalsClient({
  tournament,
  qualifiers,
  finalsMatches,
  defaultPlayerId,
}: {
  tournament: Tournament
  qualifiers: Qualifier[]
  finalsMatches: FinalsMatch[]
  defaultPlayerId: string
}) {
  const [showMatchForm, setShowMatchForm] = useState(false)
  const [round, setRound] = useState(() =>
    finalsMatches.length > 0 ? Math.max(...finalsMatches.map(m => m.round)) : 4
  )
  const [player1Id, setPlayer1Id] = useState('')
  const [player2Id, setPlayer2Id] = useState('')
  const [pair1Player2Id, setPair1Player2Id] = useState('')
  const [pair2Player2Id, setPair2Player2Id] = useState('')
  const [scheduledTime, setScheduledTime] = useState('')
  const [loading, setLoading] = useState(false)
  const [statusLoading, setStatusLoading] = useState(false)
  const [autoGenLoading, setAutoGenLoading] = useState(false)
  const [editMatch, setEditMatch] = useState<FinalsMatch | null>(null)
  const [editSets, setEditSets] = useState([
    { score1: '', score2: '' },
    { score1: '', score2: '' },
    { score1: '', score2: '' },
  ])
  const [editMode, setEditMode] = useState<'normal' | 'walkover' | 'forfeit'>('normal')
  const [editDisadvantagePlayerId, setEditDisadvantagePlayerId] = useState<string | null>(null)
  const [editLoading, setEditLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [matchTimes, setMatchTimes] = useState<Record<string, string>>(() =>
    Object.fromEntries(finalsMatches.map(m => [m.id, m.scheduled_time ?? '']))
  )

  const router = useRouter()
  const supabase = createClient()
  const isDoubles = tournament.format === 'doubles'

  const isFinalsLocked = false

  const maxRound = finalsMatches.length > 0
    ? Math.max(...finalsMatches.map(m => m.round))
    : 0

  const roundNames = ['1回戦', '2回戦', '3回戦', '準決勝', '決勝']
  const getRoundName = (r: number) => roundNames[r - 1] ?? `第${r}回戦`


  const handleStatusChange = async () => {
    const next = NEXT_STATUS[tournament.status]
    if (!next) return
    if (next.status === 'finished') {
      const incompleteFinals = finalsMatches.filter(m => m.player2_id !== null && m.winner_id === null)
      if (incompleteFinals.length > 0) {
        alert(`本戦にスコア未登録の試合が${incompleteFinals.length}試合あります。全試合を完了してから大会終了してください。`)
        return
      }
    }
    if (!confirm(`ステータスを「${next.label}」に変更しますか？`)) return
    setStatusLoading(true)
    await supabase.from('tournaments').update({ status: next.status }).eq('id', tournament.id)
    if (next.status === 'finished') {
      await supabase.rpc('update_tournament_stats', { p_tournament_id: tournament.id })
    }
    setStatusLoading(false)
    router.refresh()
  }

  const handleEditMatchSave = async () => {
    if (!editMatch || !editMatch.player1_id || !editMatch.player2_id) return
    setEditLoading(true)

    // 既スコア保存済み試合を再編集する場合はロールバック
    if (editMatch.winner_id && editMatch.rating_before1 != null) {
      await rollbackFinalsMatch(editMatch)
    }

    // 最新のプレーヤーデータ取得（ロールバック後）
    const playerIds = [editMatch.player1_id, editMatch.player2_id]
    if (isDoubles && editMatch.pair1_player2_id) playerIds.push(editMatch.pair1_player2_id)
    if (isDoubles && editMatch.pair2_player2_id) playerIds.push(editMatch.pair2_player2_id)
    const { data: playersData } = await supabase
      .from('players')
      .select('id, rating, doubles_rating, wins, losses, doubles_wins, doubles_losses, total_score, total_matches')
      .in('id', playerIds)
    const getP = (id: string) => playersData?.find(p => p.id === id)

    const p1Data = getP(editMatch.player1_id)
    const p2Data = getP(editMatch.player2_id)
    const p1partnerData = isDoubles && editMatch.pair1_player2_id ? getP(editMatch.pair1_player2_id) : null
    const p2partnerData = isDoubles && editMatch.pair2_player2_id ? getP(editMatch.pair2_player2_id) : null

    const p1Rating = isDoubles ? (p1Data?.doubles_rating ?? 1000) : (p1Data?.rating ?? 1000)
    const p2Rating = isDoubles ? (p2Data?.doubles_rating ?? 1000) : (p2Data?.rating ?? 1000)
    const p1partnerRating = isDoubles ? (p1partnerData?.doubles_rating ?? 1000) : 1000
    const p2partnerRating = isDoubles ? (p2partnerData?.doubles_rating ?? 1000) : 1000
    // For doubles ELO, use pair averages
    const eloRating1 = isDoubles && p1partnerData ? Math.round((p1Rating + p1partnerRating) / 2) : p1Rating
    const eloRating2 = isDoubles && p2partnerData ? Math.round((p2Rating + p2partnerRating) / 2) : p2Rating

    const p1Wins = isDoubles ? (p1Data?.doubles_wins ?? 0) : (p1Data?.wins ?? 0)
    const p2Wins = isDoubles ? (p2Data?.doubles_wins ?? 0) : (p2Data?.wins ?? 0)
    const p1Losses = isDoubles ? (p1Data?.doubles_losses ?? 0) : (p1Data?.losses ?? 0)
    const p2Losses = isDoubles ? (p2Data?.doubles_losses ?? 0) : (p2Data?.losses ?? 0)
    const p1partnerWins = p1partnerData?.doubles_wins ?? 0
    const p1partnerLosses = p1partnerData?.doubles_losses ?? 0
    const p2partnerWins = p2partnerData?.doubles_wins ?? 0
    const p2partnerLosses = p2partnerData?.doubles_losses ?? 0

    if (editMode === 'walkover' || editMode === 'forfeit') {
      const winnerId = editMatch.player1_id
      await supabase.from('tournament_finals_sets').delete().eq('match_id', editMatch.id)
      await supabase.from('tournament_finals_matches').update({
        winner_id: winnerId,
        mode: editMode,
        disadvantage_player_id: editDisadvantagePlayerId,
        rating_before1: eloRating1, rating_before2: eloRating2,
        rating_change1: 0, rating_change2: 0,
        wins_before1: p1Wins, wins_before2: p2Wins,
        losses_before1: p1Losses, losses_before2: p2Losses,
      }).eq('id', editMatch.id)
      // レーティング変化なし、勝敗のみ更新
      if (isDoubles) {
        await supabase.from('players').update({ doubles_wins: p1Wins + 1, total_matches: (p1Data?.total_matches ?? 0) + 1 }).eq('id', editMatch.player1_id)
        await supabase.from('players').update({ doubles_losses: p2Losses + 1, total_matches: (p2Data?.total_matches ?? 0) + 1 }).eq('id', editMatch.player2_id)
        if (editMatch.pair1_player2_id) await supabase.from('players').update({ doubles_wins: p1partnerWins + 1, total_matches: (p1partnerData?.total_matches ?? 0) + 1 }).eq('id', editMatch.pair1_player2_id)
        if (editMatch.pair2_player2_id) await supabase.from('players').update({ doubles_losses: p2partnerLosses + 1, total_matches: (p2partnerData?.total_matches ?? 0) + 1 }).eq('id', editMatch.pair2_player2_id)
      } else {
        await supabase.from('players').update({ wins: p1Wins + 1, total_matches: (p1Data?.total_matches ?? 0) + 1 }).eq('id', editMatch.player1_id)
        await supabase.from('players').update({ losses: p2Losses + 1, total_matches: (p2Data?.total_matches ?? 0) + 1 }).eq('id', editMatch.player2_id)
      }
    } else {
      const setsToInsert = editSets
        .map((s, i) => ({
          match_id: editMatch.id,
          set_number: i + 1,
          score1: parseInt(s.score1),
          score2: parseInt(s.score2),
        }))
        .filter(s => !isNaN(s.score1) && !isNaN(s.score2))

      let p1wins = 0, p2wins = 0
      setsToInsert.forEach(s => {
        if (s.score1 > s.score2) p1wins++
        else if (s.score2 > s.score1) p2wins++
      })
      const winnerId = p1wins > p2wins
        ? editMatch.player1_id
        : p2wins > p1wins
          ? editMatch.player2_id
          : null

      const numSets = setsToInsert.length
      const total1 = setsToInsert.reduce((s, x) => s + x.score1, 0)
      const total2 = setsToInsert.reduce((s, x) => s + x.score2, 0)

      let rc1 = 0, rc2 = 0
      if (winnerId && numSets > 0) {
        const avg1 = total1 / numSets
        const avg2 = total2 / numSets
        const { changeA, changeB } = calcElo(eloRating1, eloRating2, avg1, avg2)
        const bonusRate = (tournament.bonus_points ?? 0) / 100
        rc1 = changeA > 0 && bonusRate > 0 ? Math.round(changeA * (1 + bonusRate)) : changeA
        rc2 = changeB > 0 && bonusRate > 0 ? Math.round(changeB * (1 + bonusRate)) : changeB
      }

      await supabase.from('tournament_finals_sets').delete().eq('match_id', editMatch.id)
      if (setsToInsert.length > 0) {
        await supabase.from('tournament_finals_sets').insert(setsToInsert)
      }
      await supabase.from('tournament_finals_matches').update({
        winner_id: winnerId,
        mode: 'normal',
        disadvantage_player_id: editDisadvantagePlayerId,
        rating_before1: eloRating1, rating_before2: eloRating2,
        rating_change1: rc1, rating_change2: rc2,
        wins_before1: p1Wins, wins_before2: p2Wins,
        losses_before1: p1Losses, losses_before2: p2Losses,
      }).eq('id', editMatch.id)

      if (winnerId) {
        const p1Won = winnerId === editMatch.player1_id
        if (isDoubles) {
          await supabase.from('players').update({
            doubles_rating: p1Rating + rc1,
            doubles_wins: p1Wins + (p1Won ? 1 : 0),
            doubles_losses: p1Losses + (p1Won ? 0 : 1),
            total_score: (p1Data?.total_score ?? 0) + total1,
            total_matches: (p1Data?.total_matches ?? 0) + 1,
          }).eq('id', editMatch.player1_id)
          await supabase.from('players').update({
            doubles_rating: p2Rating + rc2,
            doubles_wins: p2Wins + (p1Won ? 0 : 1),
            doubles_losses: p2Losses + (p1Won ? 1 : 0),
            total_score: (p2Data?.total_score ?? 0) + total2,
            total_matches: (p2Data?.total_matches ?? 0) + 1,
          }).eq('id', editMatch.player2_id)
          if (editMatch.pair1_player2_id) {
            await supabase.from('players').update({
              doubles_rating: p1partnerRating + rc1,
              doubles_wins: p1partnerWins + (p1Won ? 1 : 0),
              doubles_losses: p1partnerLosses + (p1Won ? 0 : 1),
              total_score: (p1partnerData?.total_score ?? 0) + total1,
              total_matches: (p1partnerData?.total_matches ?? 0) + 1,
            }).eq('id', editMatch.pair1_player2_id)
          }
          if (editMatch.pair2_player2_id) {
            await supabase.from('players').update({
              doubles_rating: p2partnerRating + rc2,
              doubles_wins: p2partnerWins + (p1Won ? 0 : 1),
              doubles_losses: p2partnerLosses + (p1Won ? 1 : 0),
              total_score: (p2partnerData?.total_score ?? 0) + total2,
              total_matches: (p2partnerData?.total_matches ?? 0) + 1,
            }).eq('id', editMatch.pair2_player2_id)
          }
        } else {
          await supabase.from('players').update({
            rating: p1Rating + rc1,
            wins: p1Wins + (p1Won ? 1 : 0),
            losses: p1Losses + (p1Won ? 0 : 1),
            total_score: (p1Data?.total_score ?? 0) + total1,
            total_matches: (p1Data?.total_matches ?? 0) + 1,
          }).eq('id', editMatch.player1_id)
          await supabase.from('players').update({
            rating: p2Rating + rc2,
            wins: p2Wins + (p1Won ? 0 : 1),
            losses: p2Losses + (p1Won ? 1 : 0),
            total_score: (p2Data?.total_score ?? 0) + total2,
            total_matches: (p2Data?.total_matches ?? 0) + 1,
          }).eq('id', editMatch.player2_id)
        }
      }
    }

    setEditMatch(null)
    setEditLoading(false)
    router.refresh()
  }

  const rollbackFinalsMatch = async (m: FinalsMatch) => {
    if (
      m.player1_id && m.player2_id && m.winner_id &&
      m.rating_before1 != null && m.rating_before2 != null &&
      m.rating_change1 != null && m.rating_change2 != null &&
      m.wins_before1 != null && m.wins_before2 != null &&
      m.losses_before1 != null && m.losses_before2 != null
    ) {
      const sets = m.tournament_finals_sets
      const score1 = sets.reduce((s, x) => s + x.score1, 0)
      const score2 = sets.reduce((s, x) => s + x.score2, 0)

      if (isDoubles) {
        // Fetch all 4 players' current state for rollback
        const partnerIds = [m.player1_id, m.player2_id, m.pair1_player2_id, m.pair2_player2_id].filter(Boolean) as string[]
        const { data: allPData } = await supabase.from('players').select('id, doubles_rating, doubles_wins, doubles_losses, total_score, total_matches').in('id', partnerIds)
        const getDP = (id: string) => allPData?.find(p => p.id === id)
        const p1Won = m.winner_id === m.player1_id
        const p1d = getDP(m.player1_id)
        // For doubles, rating_before1 is pair average — use delta reversal for individual players
        await supabase.from('players').update({
          doubles_rating: Math.max(0, (p1d?.doubles_rating ?? 1000) - (m.rating_change1 ?? 0)),
          doubles_wins: m.wins_before1,
          doubles_losses: m.losses_before1,
          total_score: Math.max(0, (p1d?.total_score ?? 0) - score1),
          total_matches: Math.max(0, (p1d?.total_matches ?? 0) - 1),
        }).eq('id', m.player1_id)
        const p2d = getDP(m.player2_id)
        await supabase.from('players').update({
          doubles_rating: Math.max(0, (p2d?.doubles_rating ?? 1000) - (m.rating_change2 ?? 0)),
          doubles_wins: m.wins_before2,
          doubles_losses: m.losses_before2,
          total_score: Math.max(0, (p2d?.total_score ?? 0) - score2),
          total_matches: Math.max(0, (p2d?.total_matches ?? 0) - 1),
        }).eq('id', m.player2_id)
        if (m.pair1_player2_id) {
          const pd = getDP(m.pair1_player2_id)
          await supabase.from('players').update({
            doubles_rating: Math.max(0, (pd?.doubles_rating ?? 1000) - (m.rating_change1 ?? 0)),
            doubles_wins: Math.max(0, (pd?.doubles_wins ?? 0) - (p1Won ? 1 : 0)),
            doubles_losses: Math.max(0, (pd?.doubles_losses ?? 0) - (p1Won ? 0 : 1)),
            total_score: Math.max(0, (pd?.total_score ?? 0) - score1),
            total_matches: Math.max(0, (pd?.total_matches ?? 0) - 1),
          }).eq('id', m.pair1_player2_id)
        }
        if (m.pair2_player2_id) {
          const pd = getDP(m.pair2_player2_id)
          await supabase.from('players').update({
            doubles_rating: Math.max(0, (pd?.doubles_rating ?? 1000) - (m.rating_change2 ?? 0)),
            doubles_wins: Math.max(0, (pd?.doubles_wins ?? 0) - (p1Won ? 0 : 1)),
            doubles_losses: Math.max(0, (pd?.doubles_losses ?? 0) - (p1Won ? 1 : 0)),
            total_score: Math.max(0, (pd?.total_score ?? 0) - score2),
            total_matches: Math.max(0, (pd?.total_matches ?? 0) - 1),
          }).eq('id', m.pair2_player2_id)
        }
      } else {
        const { data: p1 } = await supabase.from('players').select('total_score, total_matches').eq('id', m.player1_id).single()
        const { data: p2 } = await supabase.from('players').select('total_score, total_matches').eq('id', m.player2_id).single()
        await supabase.from('players').update({
          rating: m.rating_before1,
          wins: m.wins_before1,
          losses: m.losses_before1,
          total_score: Math.max(0, (p1?.total_score ?? 0) - score1),
          total_matches: Math.max(0, (p1?.total_matches ?? 0) - 1),
        }).eq('id', m.player1_id)
        await supabase.from('players').update({
          rating: m.rating_before2,
          wins: m.wins_before2,
          losses: m.losses_before2,
          total_score: Math.max(0, (p2?.total_score ?? 0) - score2),
          total_matches: Math.max(0, (p2?.total_matches ?? 0) - 1),
        }).eq('id', m.player2_id)
      }
    }
  }

  const handleDeleteMatch = async (matchId: string) => {
    const match = finalsMatches.find(m => m.id === matchId)
    if (!match) return
    if (!confirm('この試合を削除しますか？\nRPと勝敗もロールバックされます。')) return
    await rollbackFinalsMatch(match)
    await supabase.from('tournament_finals_sets').delete().eq('match_id', matchId)
    await supabase.from('tournament_finals_matches').delete().eq('id', matchId)
    router.refresh()
  }

  const handleDeleteAllFinalMatches = async () => {
    if (!confirm('決勝トーナメントの試合を全て削除しますか？\nRPと勝敗もロールバックされます。')) return
    // 完了済み試合のRP・勝敗をロールバック（登録順の逆順で処理）
    const completed = finalsMatches.filter(m => m.winner_id && m.rating_change1 != null).reverse()
    for (const m of completed) {
      await rollbackFinalsMatch(m)
    }
    for (const m of finalsMatches) {
      await supabase.from('tournament_finals_sets').delete().eq('match_id', m.id)
    }
    await supabase.from('tournament_finals_matches').delete().eq('tournament_id', tournament.id)
    router.refresh()
  }

  const handleSetMatchTime = async (matchId: string, value: string) => {
    setMatchTimes(prev => ({ ...prev, [matchId]: value }))
    await supabase
      .from('tournament_finals_matches')
      .update({ scheduled_time: value || null })
      .eq('id', matchId)
  }

  const handleAutoGenerate = async () => {
    const validQualifiers = qualifiers.filter(q => q.winner && !q.winner.is_default)
    const count = validQualifiers.length

    if (count < 2) {
      alert('予選通過者が2名以上必要です')
      return
    }

    // 完了済み試合（勝者確定）がある場合は次ラウンドの生成を提案
    const completedMatches = finalsMatches.filter(m => m.winner_id !== null)
    if (completedMatches.length > 0 && finalsMatches.length > 0) {
      const maxCompletedRound = Math.max(...completedMatches.map(m => m.round))
      // 次ラウンドの存在チェック：byeではない試合（player2あり）が現ラウンドより後にあるか
      const hasNextRound = finalsMatches.some(m => m.round > maxCompletedRound && m.player2_id !== null)

      if (!hasNextRound) {
        // 次ラウンドがまだない場合、完了ラウンドの勝者から次ラウンドを生成
        const lastRoundWinners = completedMatches
          .filter(m => m.round === maxCompletedRound)
          .sort((a, b) => a.match_number - b.match_number)
          .map(m => ({
            playerId: m.winner_id!,
            name: m.winner?.name ?? '不明',
            disadvantage_player_id: m.disadvantage_player_id,
          }))

        // ディスアドバンテージ（byeで上がってきた）プレーヤーも追加
        const byeInRound = finalsMatches.filter(
          m => m.round === maxCompletedRound && m.winner_id === null && m.player2_id === null
        )
        const byePlayers = byeInRound.map(m => ({
          playerId: m.player1_id!,
          name: m.player1?.name ?? '不明',
          disadvantage_player_id: m.disadvantage_player_id,
        }))

        const allAdvancers = [...lastRoundWinners, ...byePlayers]

        // 現在ラウンドの全非Bye試合が完了しているか確認
        const totalNonByeInRound = finalsMatches.filter(
          m => m.round === maxCompletedRound && m.player2_id !== null
        ).length
        if (lastRoundWinners.length < totalNonByeInRound) {
          alert(`${getRoundName(maxCompletedRound)}の全試合が完了してから自動生成してください`)
          return
        }

        if (allAdvancers.length < 2) {
          alert('次のラウンドを生成するには2名以上の進出者が必要です')
          return
        } else {
          if (!confirm(
            `${getRoundName(maxCompletedRound)}の勝者（${allAdvancers.map(p => p.name).join('、')}）で次ラウンドを生成しますか？`
          )) return

          setAutoGenLoading(true)

          const advancerCount = allAdvancers.length
          const roundNumber = advancerCount <= 2 ? 5
            : advancerCount <= 4 ? 4
            : advancerCount <= 8 ? 3
            : advancerCount <= 16 ? 2
            : 1
          let matchNum = 1
          for (let i = 0; i < allAdvancers.length; i += 2) {
            const p1 = allAdvancers[i]
            const p2 = allAdvancers[i + 1] ?? null
            if (!p2) {
              // Byeで上がる
              await supabase.from('tournament_finals_matches').insert({
                tournament_id: tournament.id,
                round: roundNumber,
                match_number: matchNum++,
                player1_id: p1.playerId,
                player2_id: null,
                winner_id: null,
                mode: 'normal',
                disadvantage_player_id: p1.playerId,
              })
            } else {
              const hasDefault = p1.playerId === defaultPlayerId || p2.playerId === defaultPlayerId
              const winnerId = hasDefault ? (p1.playerId === defaultPlayerId ? p2.playerId : p1.playerId) : null
              const disadv = p1.disadvantage_player_id ?? p2.disadvantage_player_id ?? null
              await supabase.from('tournament_finals_matches').insert({
                tournament_id: tournament.id,
                round: roundNumber,
                match_number: matchNum++,
                player1_id: p1.playerId,
                player2_id: p2.playerId,
                winner_id: winnerId,
                mode: hasDefault ? 'walkover' : 'normal',
                disadvantage_player_id: disadv,
              })
            }
          }

          setAutoGenLoading(false)
          router.refresh()
          return
        }
      }
    }

    // 初回生成または全削除して再生成
    if (finalsMatches.length > 0) {
      const completedCount = completedMatches.length
      const msg = completedCount > 0
        ? `⚠️ ${completedCount}試合の結果が含まれています。\n全て削除してから再生成しますか？`
        : '既存の試合を全て削除してから再生成しますか？'
      if (!confirm(msg)) return
      for (const m of finalsMatches) {
        await supabase.from('tournament_finals_sets').delete().eq('match_id', m.id)
      }
      await supabase.from('tournament_finals_matches').delete().eq('tournament_id', tournament.id)
    } else {
      if (!confirm(`${count}名で決勝トーナメントの組み合わせを自動生成しますか？`)) return
    }

    setAutoGenLoading(true)

    const sorted = [...validQualifiers].sort((a, b) =>
      a.block.block_name.localeCompare(b.block.block_name)
    )

    const pairs: [Qualifier, Qualifier | null][] = []
    for (let i = 0; i < sorted.length; i += 2) {
      if (i + 1 < sorted.length) {
        pairs.push([sorted[i], sorted[i + 1]])
      } else {
        pairs.push([sorted[i], null])
      }
    }

    const totalMatches = pairs.filter(([, q2]) => q2 !== null).length
    let roundName = '1回戦'
    if (totalMatches === 1) {
      const options = ['決勝', '準決勝', '1回戦', '2回戦', '3回戦']
      const selected = window.prompt(
        `この試合のラウンド名を選んでください：\n${options.map((o, i) => `${i + 1}: ${o}`).join('\n')}\n\n番号を入力してください`,
        '1'
      )
      const idx = parseInt(selected ?? '1') - 1
      roundName = options[idx] ?? '決勝'
    } else {
      roundName = '1回戦'
    }

    const roundNumber = roundName === '決勝' ? 5
      : roundName === '準決勝' ? 4
      : roundName === '3回戦' ? 3
      : roundName === '2回戦' ? 2
      : 1

    let matchNumber = 1

    for (const [q1, q2] of pairs) {
      if (!q2) continue
      const p1id = q1.winner.player_id
      const p2id = q2.winner.player_id
      const hasDefaultInMatch = p1id === defaultPlayerId || p2id === defaultPlayerId
      const winnerId = hasDefaultInMatch ? (p1id === defaultPlayerId ? p2id : p1id) : null
      // DEFAULTが直接試合相手の場合 → 相手がディスアドバン
      // 予選ブロックにDEFAULTがいた場合 → そのブロック勝者がディスアドバン
      const disadvantagePlayerId = hasDefaultInMatch
        ? (p1id === defaultPlayerId ? p2id : p1id)
        : q1.hasDefault ? p1id
        : q2.hasDefault ? p2id
        : null

      await supabase.from('tournament_finals_matches').insert({
        tournament_id: tournament.id,
        round: roundNumber,
        match_number: matchNumber++,
        player1_id: p1id,
        player2_id: p2id,
        pair1_player2_id: isDoubles ? (q1.winner.partner_id ?? null) : null,
        pair2_player2_id: isDoubles ? (q2.winner.partner_id ?? null) : null,
        winner_id: winnerId,
        mode: hasDefaultInMatch ? 'walkover' : 'normal',
        disadvantage_player_id: disadvantagePlayerId,
      })
    }

    if (sorted.length % 2 !== 0) {
      const byePlayer = sorted[sorted.length - 1]
      // byeは同じラウンド・連番で挿入（次ラウンド生成時に正しく検出するため）
      await supabase.from('tournament_finals_matches').insert({
        tournament_id: tournament.id,
        round: roundNumber,
        match_number: matchNumber++,
        player1_id: byePlayer.winner.player_id,
        pair1_player2_id: isDoubles ? (byePlayer.winner.partner_id ?? null) : null,
        player2_id: null,
        winner_id: null,
        mode: 'normal',
        disadvantage_player_id: byePlayer.winner.player_id,
      })
    }

    setAutoGenLoading(false)
    router.refresh()
  }

  const handleRegisterMatch = async () => {
    setLoading(true)
    setError(null)

    if (!player1Id || !player2Id) {
      setError('プレーヤーを選択してください')
      setLoading(false)
      return
    }

    // 組み合わせのみ登録（スコアは編集ボタンから入力）
    const matchNumber = finalsMatches.filter(m => m.round === round).length + 1
    // For doubles, resolve partner IDs from qualifiers
    const q1 = isDoubles ? qualifiers.find(q => q.winner?.player_id === player1Id) : null
    const q2 = isDoubles ? qualifiers.find(q => q.winner?.player_id === player2Id) : null

    const { error: matchErr } = await supabase
      .from('tournament_finals_matches')
      .insert({
        tournament_id: tournament.id,
        round,
        match_number: matchNumber,
        player1_id: player1Id,
        player2_id: player2Id,
        pair1_player2_id: isDoubles ? (q1?.winner?.partner_id ?? (pair1Player2Id || null)) : null,
        pair2_player2_id: isDoubles ? (q2?.winner?.partner_id ?? (pair2Player2Id || null)) : null,
        winner_id: null,
        disadvantage_player_id: null,
        mode: 'normal',
        scheduled_time: scheduledTime || null,
      })

    if (matchErr) {
      setError('登録に失敗しました: ' + matchErr?.message)
      setLoading(false)
      return
    }

    setShowMatchForm(false)
    setPlayer1Id('')
    setPlayer2Id('')
    setScheduledTime('')
    setLoading(false)
    router.refresh()
  }

  const allPlayers = [
    ...qualifiers.map(q => q.winner?.player).filter(Boolean) as Player[],
    ...(defaultPlayerId ? [{ id: defaultPlayerId, name: 'DEFAULT（不戦勝）', avatar_url: null }] : []),
  ]
  // For doubles: pairs mapped from qualifiers (primary player id → pair label)
  const allPairs = isDoubles
    ? qualifiers
        .filter(q => q.winner)
        .map(q => ({
          primaryId: q.winner.player_id,
          partnerId: q.winner.partner_id ?? null,
          label: q.winner.partner
            ? `${q.winner.player.name} & ${q.winner.partner.name}`
            : q.winner.player.name,
        }))
    : []
  const roundsInFinals = Array.from(new Set(finalsMatches.map(m => m.round))).sort()

  const champion = isFinalsLocked
    ? finalsMatches.filter(m => m.round === maxRound && m.winner).sort((a, b) => b.match_number - a.match_number)[0]?.winner
    : null

  const finalMatch = finalsMatches.filter(m => m.round === maxRound).sort((a, b) => b.match_number - a.match_number)[0]

  const runnerUp = isFinalsLocked && finalMatch
    ? (finalMatch.winner_id === finalMatch.player1_id ? finalMatch.player2 : finalMatch.player1)
    : null

  return (
    <div className="space-y-8">
      {/* ヘッダー */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold">🏆 {tournament.name}</h1>
          <p className="text-sm text-gray-400 mt-1">決勝トーナメント管理</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {NEXT_STATUS[tournament.status] && (
            <button
              onClick={handleStatusChange}
              disabled={statusLoading}
              className={`px-4 py-2 rounded-lg text-sm font-medium text-white transition disabled:opacity-50 ${NEXT_STATUS[tournament.status].color}`}
            >
              {statusLoading ? '処理中...' : `${NEXT_STATUS[tournament.status].label} →`}
            </button>
          )}
          <Link
            href={`/shufflers/tournaments/${tournament.id}`}
            target="_blank"
            className="px-3 py-1.5 bg-purple-700 hover:bg-purple-600 rounded-lg text-sm font-medium transition"
          >
            公開ページ →
          </Link>
          <Link href={`/shufflers/admin/tournaments/${tournament.id}/qualifying`} className="text-sm text-gray-400 hover:text-white transition">
            ← 予選管理
          </Link>
        </div>
      </div>

      {isFinalsLocked && (
        <div className="p-3 bg-yellow-900/20 border border-yellow-700/30 rounded-xl">
          <p className="text-yellow-400 text-sm">✅ 大会終了済み。試合の編集のみ可能です。</p>
        </div>
      )}

      {/* 優勝者（終了後のみ） */}
      {champion && (
        <div className="p-6 bg-gradient-to-r from-yellow-900/40 to-yellow-700/20 border-2 border-yellow-400 rounded-2xl text-center">
          <p className="text-yellow-400 text-sm font-bold mb-2">👑 優勝者</p>
          <div className="flex items-center justify-center gap-3">
            {champion.avatar_url && (
              <img src={champion.avatar_url} className="w-16 h-16 rounded-full border-2 border-yellow-400 object-cover" />
            )}
            <p className="text-2xl font-bold text-yellow-100">{champion.name}</p>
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
            <p className="text-xl font-bold text-gray-200">{runnerUp.name}</p>
          </div>
        </div>
      )}

      {/* 予選通過者 */}
      <div>
        <h2 className="text-lg font-semibold text-gray-300 mb-3">予選通過者</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {qualifiers.map(q => (
            <div key={q.block.id} className="p-3 bg-purple-900/20 border border-purple-800/30 rounded-xl">
              <p className="text-xs text-gray-400 mb-1">ブロック{q.block.block_name}</p>
              {q.winner ? (
                <div className="flex items-center gap-2">
                  {q.winner.player.avatar_url && (
                    <img src={q.winner.player.avatar_url} className="w-8 h-8 rounded-full object-cover" />
                  )}
                  <div>
                    <p className="text-sm font-medium text-white">
                      {q.winner.player.name}
                      {isDoubles && q.winner.partner && ` & ${q.winner.partner.name}`}
                    </p>
                    {q.hasDefault && (
                      <span className="text-[10px] text-orange-400">※1勝ディスアドバンテージ</span>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-gray-500">未決定</p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 組み合わせ自動生成 */}
      {!isFinalsLocked && (
        <div className="p-4 bg-blue-900/20 border border-blue-700/30 rounded-xl flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-blue-300">🎲 組み合わせを自動生成</p>
            <p className="text-xs text-gray-400 mt-0.5">
              予選通過者をブロック順にペアリング（A vs B、C vs D...奇数の場合は最後の1人がディスアドバンテージ）
            </p>
          </div>
          <button
            onClick={handleAutoGenerate}
            disabled={autoGenLoading}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg text-sm font-medium transition whitespace-nowrap"
          >
            {autoGenLoading ? '生成中...' : '自動生成'}
          </button>
        </div>
      )}

      {/* 全試合削除 */}
      {!isFinalsLocked && finalsMatches.length > 0 && (
        <div className="flex justify-end">
          <button
            onClick={handleDeleteAllFinalMatches}
            className="text-xs px-3 py-1.5 bg-red-900/30 hover:bg-red-800/50 rounded-lg text-red-400 transition"
          >
            🗑️ 全試合削除
          </button>
        </div>
      )}

      {/* 決勝トーナメント試合一覧 */}
      {roundsInFinals.map(r => (
        <div key={r}>
          <h2 className="text-lg font-semibold text-gray-300 mb-3">{getRoundName(r)}</h2>
          <div className="space-y-3">
            {finalsMatches.filter(m => m.round === r).map(match => (
              <div key={match.id} className="p-4 bg-purple-900/20 border border-purple-800/30 rounded-xl">
                <div className="flex items-center gap-4">
                  <div className="flex-1 text-right">
                    <p className={`font-semibold ${match.winner_id === match.player1_id ? 'text-white' : 'text-gray-400'}`}>
                      {match.player1?.name ?? '未定'}
                      {isDoubles && match.pair1_player2 && ` & ${match.pair1_player2.name}`}
                    </p>
                    {match.disadvantage_player_id === match.player1_id && (
                      <span className="text-xs text-orange-400">1勝ディスアドバンテージ</span>
                    )}
                    {match.disadvantage_player_id && match.disadvantage_player_id !== match.player1_id && match.player1_id && (
                      <span className="text-xs text-blue-400">1勝アドバンテージ</span>
                    )}
                  </div>
                  <div className="text-center flex-shrink-0 space-y-1">
                    {match.tournament_finals_sets.sort((a, b) => a.set_number - b.set_number).map(s => (
                      <p key={s.id} className="text-xs text-gray-300">
                        第{s.set_number}セット: {s.score1} - {s.score2}
                      </p>
                    ))}
                    {match.mode === 'walkover' && <span className="text-xs text-yellow-400">不戦勝</span>}
                    {match.mode === 'forfeit' && <span className="text-xs text-orange-400">棄権</span>}
                    {!match.winner_id && match.mode === 'normal' && <span className="text-xs text-gray-500">未登録</span>}
                  </div>
                  <div className="flex-1">
                    <p className={`font-semibold ${match.winner_id === match.player2_id ? 'text-white' : 'text-gray-400'}`}>
                      {match.player2?.name ?? '未定'}
                      {isDoubles && match.pair2_player2 && ` & ${match.pair2_player2.name}`}
                    </p>
                    {match.disadvantage_player_id === match.player2_id && (
                      <span className="text-xs text-orange-400">1勝ディスアドバンテージ</span>
                    )}
                    {match.disadvantage_player_id && match.disadvantage_player_id !== match.player2_id && match.player2_id && (
                      <span className="text-xs text-blue-400">1勝アドバンテージ</span>
                    )}
                  </div>
                </div>
                {match.winner && (
                  <p className="text-xs text-green-400 text-center mt-2">
                    🏆 {match.winner.name}{isDoubles && match.winner_id === match.player1_id && match.pair1_player2 ? ` & ${match.pair1_player2.name}` : ''}{isDoubles && match.winner_id === match.player2_id && match.pair2_player2 ? ` & ${match.pair2_player2.name}` : ''} の勝利
                  </p>
                )}
                {/* 開始時間設定 */}
                <div className="flex items-center gap-2 mt-3">
                  <span className="text-xs text-gray-400 flex-shrink-0">⏰ 開始時間</span>
                  {!isFinalsLocked ? (
                    <select
                      value={matchTimes[match.id] ?? match.scheduled_time ?? ''}
                      onChange={e => handleSetMatchTime(match.id, e.target.value)}
                      className="flex-1 bg-purple-900/30 border border-purple-700/50 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    >
                      <option value="">未設定</option>
                      {timeOptions.map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-blue-300">{match.scheduled_time ?? '未設定'}</span>
                  )}
                </div>
                {!isFinalsLocked && (
                  <div className="flex justify-end gap-2 mt-2">
                    <button
                      onClick={() => handleDeleteMatch(match.id)}
                      className="text-xs px-2 py-0.5 bg-red-900/30 hover:bg-red-800/50 rounded text-red-400 transition"
                    >
                      削除
                    </button>
                    <button
                      onClick={() => {
                        setEditMatch(match)
                        setEditMode(match.mode === 'walkover' ? 'walkover' : match.mode === 'forfeit' ? 'forfeit' : 'normal')
                        setEditDisadvantagePlayerId(match.disadvantage_player_id)
                        const currentSets = match.tournament_finals_sets.sort((a, b) => a.set_number - b.set_number)
                        setEditSets([0, 1, 2].map(i => ({
                          score1: currentSets[i]?.score1?.toString() ?? '',
                          score2: currentSets[i]?.score2?.toString() ?? '',
                        })))
                      }}
                      className="text-xs px-2 py-0.5 bg-purple-700/50 hover:bg-purple-600/50 rounded text-purple-300 transition"
                    >
                      編集
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* 試合登録（ロック中は非表示） */}
      {!isFinalsLocked && (
        <div>
          {finalsMatches.some(m => m.player2_id !== null && m.winner_id === null) && (
            <div className="mb-3 p-3 bg-yellow-900/20 border border-yellow-700/30 rounded-xl text-xs text-yellow-300">
              ⚠️ スコア未登録の試合があります。各試合の <strong>編集</strong> ボタンからスコアを入力してください。全て登録済みになると次のラウンドを自動生成できます。
            </div>
          )}
          <button
            onClick={() => setShowMatchForm(!showMatchForm)}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg text-sm font-medium transition"
          >
            {showMatchForm ? 'キャンセル' : '+ 決勝トーナメント試合を登録'}
          </button>

          {showMatchForm && (
            <div className="mt-4 p-5 bg-purple-900/20 border border-purple-800/30 rounded-2xl space-y-4">
              <p className="text-xs text-gray-400">組み合わせと開始時間を登録します。スコアは後から編集ボタンで入力できます。</p>

              {error && (
                <p className="text-sm text-red-400 bg-red-900/20 px-3 py-2 rounded-lg">{error}</p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm text-gray-300 mb-1">ラウンド</label>
                  <select
                    value={round}
                    onChange={e => setRound(parseInt(e.target.value))}
                    className="w-full bg-purple-900/30 border border-purple-700/50 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    {[1, 2, 3, 4, 5].map(r => (
                      <option key={r} value={r}>{getRoundName(r)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-gray-300 mb-1">開始時間</label>
                  <select
                    value={scheduledTime}
                    onChange={e => setScheduledTime(e.target.value)}
                    className="w-full bg-purple-900/30 border border-purple-700/50 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="">未設定</option>
                    {timeOptions.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">{isDoubles ? 'ペア1' : 'プレーヤー1'}</label>
                  {isDoubles ? (
                    <select value={player1Id} onChange={e => {
                      setPlayer1Id(e.target.value)
                      setPair1Player2Id(allPairs.find(p => p.primaryId === e.target.value)?.partnerId ?? '')
                    }}
                      className="w-full bg-purple-900/30 border border-purple-700/50 rounded-lg px-2 py-1.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    >
                      <option value="">選択</option>
                      {allPairs.filter(p => p.primaryId !== player2Id).map(p => (
                        <option key={p.primaryId} value={p.primaryId}>{p.label}</option>
                      ))}
                    </select>
                  ) : (
                    <select value={player1Id} onChange={e => setPlayer1Id(e.target.value)}
                      className="w-full bg-purple-900/30 border border-purple-700/50 rounded-lg px-2 py-1.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    >
                      <option value="">選択</option>
                      {allPlayers.filter(p => p.id !== player2Id).map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">{isDoubles ? 'ペア2' : 'プレーヤー2'}</label>
                  {isDoubles ? (
                    <select value={player2Id} onChange={e => {
                      setPlayer2Id(e.target.value)
                      setPair2Player2Id(allPairs.find(p => p.primaryId === e.target.value)?.partnerId ?? '')
                    }}
                      className="w-full bg-purple-900/30 border border-purple-700/50 rounded-lg px-2 py-1.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    >
                      <option value="">選択</option>
                      {allPairs.filter(p => p.primaryId !== player1Id).map(p => (
                        <option key={p.primaryId} value={p.primaryId}>{p.label}</option>
                      ))}
                    </select>
                  ) : (
                    <select value={player2Id} onChange={e => setPlayer2Id(e.target.value)}
                      className="w-full bg-purple-900/30 border border-purple-700/50 rounded-lg px-2 py-1.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    >
                      <option value="">選択</option>
                      {allPlayers.filter(p => p.id !== player1Id).map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <button onClick={handleRegisterMatch} disabled={loading || !player1Id || !player2Id}
                className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-2 rounded-lg text-sm font-medium transition"
              >
                {loading ? '登録中...' : '組み合わせを登録'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* 試合編集モーダル */}
      {editMatch && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
          <div className="bg-[#1e0f3a] border border-purple-800/50 rounded-2xl p-6 w-full max-w-sm space-y-4">
            <h2 className="text-lg font-bold">試合を編集</h2>
            <div className="flex items-center justify-between text-sm text-gray-300">
              <span className="font-medium">
                {editMatch.player1?.name ?? '未定'}
                {isDoubles && editMatch.pair1_player2 && ` & ${editMatch.pair1_player2.name}`}
              </span>
              <span className="text-gray-500">vs</span>
              <span className="font-medium">
                {editMatch.player2?.name ?? '未定'}
                {isDoubles && editMatch.pair2_player2 && ` & ${editMatch.pair2_player2.name}`}
              </span>
            </div>

            {/* モード選択 */}
            <div className="flex gap-2 bg-black/20 rounded-lg p-1">
              {(['normal', 'walkover', 'forfeit'] as const).map(m => (
                <button key={m} type="button" onClick={() => setEditMode(m)}
                  className={`flex-1 py-1.5 rounded-md text-xs font-medium transition ${editMode === m ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'}`}
                >
                  {m === 'normal' ? '通常' : m === 'walkover' ? '不戦勝' : '棄権'}
                </button>
              ))}
            </div>

            {/* ディスアドバンテージ設定 */}
            {editMatch.player1_id && editMatch.player2_id && (
              <div className="space-y-1">
                <label className="block text-xs text-gray-400">1試合ディスアドバンテージ</label>
                <div className="flex gap-2">
                  {([
                    { label: 'なし', value: null },
                    { label: editMatch.player1?.name ?? 'P1', value: editMatch.player1_id },
                    { label: editMatch.player2?.name ?? 'P2', value: editMatch.player2_id },
                  ] as { label: string; value: string | null }[]).map(opt => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setEditDisadvantagePlayerId(opt.value)}
                      className={`flex-1 py-1.5 rounded-md text-xs font-medium transition ${editDisadvantagePlayerId === opt.value ? 'bg-amber-700 text-white' : 'bg-black/20 text-gray-400 hover:text-white'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 通常モードのみセットスコア */}
            {editMode === 'normal' && (
              <div className="space-y-2">
                <label className="block text-xs text-gray-400">セットスコア（3セットマッチ）</label>
                {editSets.map((s, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-xs text-gray-500 w-16">第{i + 1}セット</span>
                    <input type="number" min="0" max="15" value={s.score1}
                      onChange={e => { const u = [...editSets]; u[i] = { ...u[i], score1: e.target.value }; setEditSets(u) }}
                      className="flex-1 bg-purple-900/30 border border-purple-700/50 rounded-lg px-2 py-1 text-sm text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    />
                    <span className="text-gray-400">-</span>
                    <input type="number" min="0" max="15" value={s.score2}
                      onChange={e => { const u = [...editSets]; u[i] = { ...u[i], score2: e.target.value }; setEditSets(u) }}
                      className="flex-1 bg-purple-900/30 border border-purple-700/50 rounded-lg px-2 py-1 text-sm text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    />
                  </div>
                ))}
              </div>
            )}

            {editMode === 'walkover' && (
              <div className="p-3 bg-yellow-900/20 border border-yellow-700/30 rounded-lg">
                <p className="text-xs text-yellow-400">⚠️ {editMatch.player1?.name ?? '未定'} の不戦勝として登録されます</p>
              </div>
            )}
            {editMode === 'forfeit' && (
              <div className="p-3 bg-orange-900/20 border border-orange-700/30 rounded-lg">
                <p className="text-xs text-orange-400">⚠️ {editMatch.player2?.name ?? '未定'} の棄権として {editMatch.player1?.name ?? '未定'} の勝利になります</p>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={handleEditMatchSave} disabled={editLoading}
                className="flex-1 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-2 rounded-lg text-sm font-medium transition"
              >
                {editLoading ? '保存中...' : '保存'}
              </button>
              <button onClick={() => setEditMatch(null)}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg text-sm transition"
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}