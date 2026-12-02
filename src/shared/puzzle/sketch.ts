// A flat front view of a tree and its outline: branches as lines, leaves as
// dots. The post preview and the grove on the result card both draw these,
// without needing three.js.

import type {Drawing} from '../api.ts'
import type {Species} from '../tree/species.ts'
import {thickness} from '../tree/thickness.ts'
import type {Puzzle} from './daily.ts'
import {leafCenters2d} from './score.ts'

/** Big trees are thinned to about this many leaves. */
export const MAX_LEAVES = 600
/** Leaves are drawn a bit smaller than they are, so branches show through. */
const LEAF_SCALE = 0.35
/** Flat leaf colours that match each species' leaves in the 3D game. */
export const LEAF_COLORS: Record<Species, string> = {
  oak: 'rgb(95 138 58 / 0.85)',
  ash: 'rgb(95 138 58 / 0.85)',
  pine: 'rgb(62 104 56 / 0.85)',
  aspen: 'rgb(214 160 40 / 0.85)',
}

/** The puzzle's tree with the removed branches (and their leaves) left out. */
export function sketch(
  puzzle: Pick<Puzzle, 'model' | 'shape' | 'species'>,
  removed: ReadonlySet<number> = new Set(),
): Drawing {
  const {model, shape, species} = puzzle
  const step = Math.ceil(model.leaves.length / MAX_LEAVES)
  const centers = leafCenters2d(model)
  const sizes = model.leaves.map(leaf => leaf.size)
  const averageSize = sizes.reduce((a, b) => a + b, 0) / (sizes.length || 1)

  return {
    outline: shape.points.map(([x, y]) => [round(x), round(y)]),
    branches: model.branches
      .filter((_, id) => !removed.has(id))
      .map(branch =>
        branch.sections.map(({origin, radius}) => [
          round(origin.x),
          round(origin.y),
          round(radius * thickness(branch.level)),
        ]),
      ),
    leaves: centers
      .filter(
        (_, index) =>
          index % step === 0 && !removed.has(model.leaves[index]?.branch ?? -1),
      )
      .map(([x, y]) => [round(x), round(y)]),
    leafRadius: round(averageSize * LEAF_SCALE),
    leafColor: LEAF_COLORS[species],
  }
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
