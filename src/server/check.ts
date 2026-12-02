// Replays a submitted attempt with the shared puzzle code, so the score on
// the leaderboard is the server's, not whatever the client claims.

import type {PlayerResult} from '../shared/api.ts'
import {
  type Puzzle,
  puzzleForNumber,
  puzzleNumber,
} from '../shared/puzzle/daily.ts'
import {score} from '../shared/puzzle/score.ts'
import {stars} from '../shared/puzzle/stars.ts'
import {CutHistory} from '../shared/tree/history.ts'

/** No real attempt needs anywhere near this many cuts. */
export const MAX_CUTS = 200
/**
 * Generated puzzles kept in memory: today and yesterday are played, and
 * tomorrow's outline choices are drawn for the vote.
 */
const CACHE_SIZE = 8

const cache = new Map<string, Puzzle>()

export function todayNumber(now = new Date()): number {
  return puzzleNumber(now)
}

export function cachedPuzzle(number: number, variant = 0): Puzzle {
  const key = `${number}:${variant}`
  let puzzle = cache.get(key)
  if (!puzzle) {
    puzzle = puzzleForNumber(number, variant)
    cache.set(key, puzzle)
    const oldest = cache.keys().next().value
    if (cache.size > CACHE_SIZE && oldest !== undefined) cache.delete(oldest)
  }
  return puzzle
}

export type Checked =
  | {ok: true; puzzle: number; cuts: number[]; result: PlayerResult}
  | {ok: false; error: string}

/**
 * Checks a submission for today's or yesterday's puzzle. Yesterday still
 * counts so a game started just before midnight UTC isn't lost. puzzleOf
 * gives the puzzle with the outline that was voted in.
 */
export async function checkSubmission(
  req: unknown,
  today: number,
  puzzleOf: (number: number) => Promise<Puzzle>,
): Promise<Checked> {
  if (typeof req !== 'object' || req === null) {
    return {ok: false, error: 'bad request'}
  }
  const {puzzle, cuts, hintUsed} = req as Record<string, unknown>
  if (
    typeof puzzle !== 'number' ||
    !Number.isInteger(puzzle) ||
    puzzle < today - 1 ||
    puzzle > today
  ) {
    return {ok: false, error: 'not a current puzzle'}
  }
  if (
    !Array.isArray(cuts) ||
    cuts.length > MAX_CUTS ||
    !cuts.every(cut => Number.isInteger(cut))
  ) {
    return {ok: false, error: 'bad cuts'}
  }
  if (typeof hintUsed !== 'boolean') return {ok: false, error: 'bad hint'}

  const daily = await puzzleOf(puzzle)
  const history = new CutHistory(daily.model)
  for (const cut of cuts as number[]) {
    if (!history.cut(cut)) return {ok: false, error: 'bad cuts'}
  }
  const final = score(
    daily.model,
    history.cuts,
    daily.shape,
    daily.targetCuts,
    hintUsed,
  )
  if (!final.fits) return {ok: false, error: 'tree does not fit'}

  return {
    ok: true,
    puzzle,
    cuts: [...history.cuts],
    result: {
      points: final.points,
      stars: stars(final, daily.bestKept),
      cuts: final.cuts,
      kept: final.kept,
      total: final.total,
      hintUsed,
    },
  }
}
