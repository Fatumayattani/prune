// Stars on the result card, so there's always something to chase:
//   1 star  the tree fits the shape
//   2 stars ...within the target number of cuts
//   3 stars ...and within 3% of the best possible, without the hint

import type {Score} from './score.ts'

/** How close to the best possible share of leaves counts as "best". */
export const BEST_TOLERANCE = 0.03

export function stars(result: Score, bestKept: number): 0 | 1 | 2 | 3 {
  if (!result.fits) return 0
  const withinTarget =
    result.targetCuts === undefined || result.cuts <= result.targetCuts
  if (!withinTarget) return 1
  const nearBest = result.kept / result.total >= bestKept - BEST_TOLERANCE
  return nearBest && !result.hintUsed ? 3 : 2
}
