// The one-line result players share in the comments. Built on the server
// from the saved result, so a comment can't claim a score nobody earned.

import type {PlayerResult} from './api.ts'

export function starText(stars: number): string {
  return '★'.repeat(stars) + '☆'.repeat(3 - stars)
}

export function resultText(
  puzzle: number,
  result: PlayerResult,
  targetCuts: number,
): string {
  const kept = Math.round((result.kept / result.total) * 100)
  const hint = result.hintUsed ? ' · used the hint' : ''
  return `Prune #${puzzle} ${starText(result.stars)} ${result.points} points · ${kept}% of leaves kept · ${result.cuts} cuts (target ${targetCuts})${hint}`
}
