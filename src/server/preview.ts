// A flat front view of a puzzle, small enough to send to the post preview
// without shipping three.js and the tree generator to every feed.

import type {Drawing} from '../shared/api.ts'
import {leafCenters2d} from '../shared/puzzle/score.ts'
import {thickness} from '../shared/tree/thickness.ts'
import {cachedPuzzle} from './check.ts'

/** Big trees are thinned to about this many leaves. */
export const MAX_LEAVES = 600
/** Leaves are drawn a bit smaller than they are, so branches show through. */
const LEAF_SCALE = 0.35

const cache = new Map<number, Drawing>()

export function drawing(number: number): Drawing {
  const saved = cache.get(number)
  if (saved) return saved

  const {model, shape} = cachedPuzzle(number)
  const step = Math.ceil(model.leaves.length / MAX_LEAVES)
  const centers = leafCenters2d(model)
  const sizes = model.leaves.map(leaf => leaf.size)
  const averageSize = sizes.reduce((a, b) => a + b, 0) / (sizes.length || 1)

  const result: Drawing = {
    outline: shape.points.map(([x, y]) => [round(x), round(y)]),
    branches: model.branches.map(branch =>
      branch.sections.map(({origin, radius}) => [
        round(origin.x),
        round(origin.y),
        round(radius * thickness(branch.level)),
      ]),
    ),
    leaves: centers
      .filter((_, index) => index % step === 0)
      .map(([x, y]) => [round(x), round(y)]),
    leafRadius: round(averageSize * LEAF_SCALE),
  }
  cache.set(number, result)
  if (cache.size > 3) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  return result
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
