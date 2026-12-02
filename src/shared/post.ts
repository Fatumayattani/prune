// Each daily post stores its puzzle number in postData. A post plays its own
// puzzle while it's still current (today or yesterday), and today's after
// that, so an old post in someone's feed is never a dead end.

import type {Puzzle} from './puzzle/daily.ts'

/** variant is the outline that won the vote; missing on older posts. */
export type PrunePostData = {puzzle: number; variant?: number}

/** The puzzle number saved on a post, if it has one. */
export function postPuzzle(postData: unknown): number | undefined {
  if (typeof postData !== 'object' || postData === null) return
  const {puzzle} = postData as Record<string, unknown>
  return Number.isInteger(puzzle) ? (puzzle as number) : undefined
}

/** The outline variant saved on a post, if it has one. */
export function postVariant(postData: unknown): number | undefined {
  if (typeof postData !== 'object' || postData === null) return
  const {variant} = postData as Record<string, unknown>
  return Number.isInteger(variant) ? (variant as number) : undefined
}

/** Which puzzle a post plays right now. */
export function playablePuzzle(postData: unknown, today: number): number {
  const own = postPuzzle(postData)
  return own !== undefined && own >= today - 1 && own <= today ? own : today
}

export function postTitle(puzzle: Puzzle): string {
  const species = puzzle.species[0]?.toUpperCase() + puzzle.species.slice(1)
  return `Prune #${puzzle.number} · ${puzzle.weekday} ${species} · target ${puzzle.targetCuts} cuts`
}
