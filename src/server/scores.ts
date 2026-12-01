// Results, leaderboards and streaks in Redis.
//   results:<puzzle>  hash   userId -> PlayerResult JSON (first one wins)
//   cuts:<puzzle>     hash   username -> cut branch ids JSON, for the grove
//   board:<puzzle>    zset   username -> points
//   player:<userId>   hash   last puzzle solved, streak, best streak

import {redis} from '@devvit/web/server'
import type {
  GroveEntry,
  LeaderboardEntry,
  PlayerResult,
  Standing,
} from '../shared/api.ts'

/** How many names the result card lists. */
export const TOP_COUNT = 5
const MAX_POINTS = 100

const resultsKey = (puzzle: number): string => `results:${puzzle}`
const cutsKey = (puzzle: number): string => `cuts:${puzzle}`
const boardKey = (puzzle: number): string => `board:${puzzle}`
const playerKey = (userId: string): string => `player:${userId}`

export type Player = {userId: string; username: string}

/**
 * Saves the player's result if it's their first for this puzzle. Returns
 * false if they already have one, which then stays the official result.
 */
export async function recordResult(
  puzzle: number,
  player: Player,
  result: PlayerResult,
  cuts: readonly number[],
): Promise<boolean> {
  const added = await redis.hSetNX(
    resultsKey(puzzle),
    player.userId,
    JSON.stringify(result),
  )
  if (!added) return false
  await redis.hSet(cutsKey(puzzle), {[player.username]: JSON.stringify(cuts)})
  await redis.zAdd(boardKey(puzzle), {
    member: player.username,
    score: result.points,
  })
  await extendStreak(puzzle, player.userId)
  return true
}

async function extendStreak(puzzle: number, userId: string): Promise<void> {
  const saved = await redis.hGetAll(playerKey(userId))
  const last = Number(saved.last ?? 0)
  // A late result for yesterday after today is already in changes nothing.
  if (puzzle <= last) return
  const streak = last === puzzle - 1 ? Number(saved.streak ?? 0) + 1 : 1
  const best = Math.max(Number(saved.best ?? 0), streak)
  await redis.hSet(playerKey(userId), {
    last: String(puzzle),
    streak: String(streak),
    best: String(best),
  })
}

export async function standing(
  puzzle: number,
  player: Player | undefined,
): Promise<Standing> {
  const [mine, players, top, streaks] = await Promise.all([
    player ? findResult(puzzle, player.userId) : null,
    redis.zCard(boardKey(puzzle)),
    topPlayers(puzzle),
    player
      ? redis.hGetAll(playerKey(player.userId))
      : ({} as Record<string, string>),
  ])

  // The streak is still alive if the last solve was this puzzle or the one
  // before it (today's isn't done yet).
  const last = Number(streaks.last ?? 0)
  const streak = last >= puzzle - 1 ? Number(streaks.streak ?? 0) : 0

  return {
    puzzle,
    username: player?.username ?? null,
    mine,
    rank: mine ? await rankOf(puzzle, mine.points) : null,
    players,
    streak,
    bestStreak: Number(streaks.best ?? 0),
    top,
    grove: mine ? await groveOf(puzzle, top) : [],
  }
}

export async function findResult(
  puzzle: number,
  userId: string,
): Promise<PlayerResult | null> {
  const json = await redis.hGet(resultsKey(puzzle), userId)
  return json ? (JSON.parse(json) as PlayerResult) : null
}

/** One more than the number of players with strictly more points. */
async function rankOf(puzzle: number, points: number): Promise<number> {
  if (points >= MAX_POINTS) return 1
  const above = await redis.zRange(boardKey(puzzle), points + 1, MAX_POINTS, {
    by: 'score',
  })
  return above.length + 1
}

async function topPlayers(puzzle: number): Promise<LeaderboardEntry[]> {
  const best = await redis.zRange(boardKey(puzzle), 0, TOP_COUNT - 1, {
    by: 'rank',
    reverse: true,
  })
  return best.map(({member, score}) => ({username: member, points: score}))
}

async function groveOf(
  puzzle: number,
  top: readonly LeaderboardEntry[],
): Promise<GroveEntry[]> {
  if (top.length === 0) return []
  const saved = await redis.hMGet(
    cutsKey(puzzle),
    top.map(entry => entry.username),
  )
  return top.flatMap((entry, index) => {
    const json = saved[index]
    return json ? [{...entry, cuts: JSON.parse(json) as number[]}] : []
  })
}
