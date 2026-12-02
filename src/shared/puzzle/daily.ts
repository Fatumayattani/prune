// The daily puzzle. Everyone gets the same tree and shape on the same UTC
// day. The shape is built by secretly pruning the tree first, so every
// puzzle is solvable within its target number of cuts.

import {removedBranches} from '../tree/cut.ts'
import {generateTree, type TreeModel} from '../tree/model.ts'
import {Rng} from '../tree/rng.ts'
import {type Species, treeOptions} from '../tree/species.ts'
import {fitsShape, leafCenters2d, score} from './score.ts'
import type {Point2, Shape} from './shape.ts'
import {silhouette} from './silhouette.ts'

/** The hidden solution must remove at least this share of the leaves. */
const MIN_REMOVED = 0.06
/** Every puzzle needs at least this many cuts, even on Monday. */
export const MIN_TARGET_CUTS = 2

/** Puzzle #1 was on this UTC day. */
const FIRST_DAY = Date.UTC(2026, 10, 24)
const DAY_MS = 24 * 60 * 60 * 1000

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

type Difficulty = {
  readonly species: Species
  /** How many cuts the hidden solution tries to make. */
  readonly cuts: number
  /** How loosely the shape hugs the pruned tree, in grid cells. */
  readonly margin: number
}

/** Seed offset between outline variants of the same day. */
const VARIANT_SEED_STEP = 1009

/** Indexed by UTC weekday (0 = Sunday). Easy on Monday, hardest on Sunday. */
const WEEK: readonly Difficulty[] = [
  {species: 'oak', cuts: 5, margin: 1},
  {species: 'oak', cuts: 2, margin: 1},
  {species: 'ash', cuts: 2, margin: 1},
  {species: 'aspen', cuts: 3, margin: 1},
  {species: 'oak', cuts: 3, margin: 1},
  {species: 'ash', cuts: 4, margin: 1},
  {species: 'aspen', cuts: 4, margin: 1},
]

export type Puzzle = {
  /** 1 for the first day, counting up. */
  readonly number: number
  /** UTC date as YYYY-MM-DD. */
  readonly date: string
  /**
   * Which of the day's outlines this is. 0 is the default; the others come
   * from different hidden prunings of the same tree, for the shape vote.
   */
  readonly variant: number
  readonly weekday: (typeof WEEKDAYS)[number]
  readonly species: Species
  readonly model: TreeModel
  readonly shape: Shape
  readonly targetCuts: number
  /** The hidden solution's cuts. Not shown to players. */
  readonly solution: readonly number[]
  /** Share of leaves the hidden solution keeps (0 to 1). */
  readonly bestKept: number
}

export function puzzleNumber(date: Date): number {
  const day = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  )
  return Math.round((day - FIRST_DAY) / DAY_MS) + 1
}

export function puzzleForNumber(number: number, variant = 0): Puzzle {
  const day = new Date(FIRST_DAY + (number - 1) * DAY_MS)
  const date = day.toISOString().slice(0, 10)
  const weekdayIndex = day.getUTCDay()
  const difficulty = WEEK[weekdayIndex] ?? WEEK[1]
  if (!difficulty) throw Error('no difficulty table')

  const seed =
    day.getUTCFullYear() * 10000 +
    (day.getUTCMonth() + 1) * 100 +
    day.getUTCDate()
  const model = generateTree(treeOptions(difficulty.species, seed))
  // Same tree for every variant; only the hidden pruning (and so the outline)
  // changes. Variant 0 keeps the original seed, so old puzzles don't change.
  const rng = new Rng(seed * 31 + 7 + variant * VARIANT_SEED_STEP)

  // Try a few hidden solutions and keep the best: at least two cuts, a
  // meaningful share of leaves removed, and a target within one cut of the
  // day's.
  const badness = (c: Candidate) =>
    (c.targetCuts < MIN_TARGET_CUTS ? 100 : 0) +
    (c.bestKept > 1 - MIN_REMOVED ? 10 : 0) +
    Math.abs(c.targetCuts - difficulty.cuts)
  let best: Candidate | undefined
  for (let attempt = 0; attempt < 40; attempt++) {
    // Aim one cut higher than the target, because cuts the shape turns out
    // not to need are dropped.
    const candidate = attemptPuzzle(
      model,
      {...difficulty, cuts: difficulty.cuts + 1},
      rng,
    )
    if (!candidate) continue
    if (!best || badness(candidate) < badness(best)) best = candidate
    if (badness(best) <= 1) break
  }
  if (!best) throw Error(`could not build puzzle ${number}`)

  return {
    number,
    date,
    variant,
    weekday: WEEKDAYS[weekdayIndex] ?? 'Monday',
    species: difficulty.species,
    ...best,
  }
}

export function puzzleForDate(date: Date): Puzzle {
  return puzzleForNumber(puzzleNumber(date))
}

type Candidate = Omit<
  Puzzle,
  'number' | 'date' | 'variant' | 'weekday' | 'species'
>

function attemptPuzzle(
  model: TreeModel,
  difficulty: Difficulty,
  rng: Rng,
): Candidate | undefined {
  const total = model.leaves.length
  const leavesUnder = leafCounts(model)

  // Candidate cuts: real branches whose removal takes a noticeable but not
  // overwhelming share of the leaves.
  const candidates = model.branches.filter(branch => {
    if (branch.parent === undefined) return false
    const share = (leavesUnder[branch.id] ?? 0) / total
    return share >= 0.01 && share <= 0.3
  })

  const chosen: number[] = []
  const removed = new Set<number>()
  for (let tries = 0; tries < 200 && chosen.length < difficulty.cuts; tries++) {
    const pick = candidates[Math.floor(rng.random() * candidates.length)]
    if (!pick || removed.has(pick.id)) continue
    // Skip branches that contain an earlier pick (cutting them would make
    // the earlier cut pointless).
    const subtree = removedBranches(model, [pick.id])
    if (chosen.some(id => subtree.has(id))) continue
    const after = removedBranches(model, [...chosen, pick.id])
    const keptLeaves = model.leaves.filter(l => !after.has(l.branch)).length
    if (keptLeaves / total < 0.55) continue
    chosen.push(pick.id)
    for (const id of after) removed.add(id)
  }
  if (chosen.length === 0) return undefined

  const cell = model.options.leaves.size * 0.6
  for (
    let margin = difficulty.margin;
    margin <= difficulty.margin + 3;
    margin++
  ) {
    const shape = shapeAround(model, removed, cell, margin)
    if (!shape) continue
    if (!fitsShape(model, chosen, shape)) continue

    // Keep only the cuts that are actually needed for this shape.
    const needed = chosen.filter(
      cut =>
        !fitsShape(
          model,
          chosen.filter(other => other !== cut),
          shape,
        ),
    )
    if (needed.length === 0) return undefined
    if (!fitsShape(model, needed, shape)) continue

    const result = score(model, needed, shape)
    return {
      model,
      shape,
      targetCuts: needed.length,
      solution: needed,
      bestKept: result.kept / total,
    }
  }
  return undefined
}

/** The outline of the tree after the hidden cuts, grown by a margin. */
function shapeAround(
  model: TreeModel,
  removed: ReadonlySet<number>,
  cell: number,
  margin: number,
): Shape | undefined {
  const centers = leafCenters2d(model)
  const required = centers.filter(
    (_, i) => !removed.has(model.leaves[i]?.branch ?? -1),
  )
  const segments: [Point2, Point2][] = []
  for (const branch of model.branches) {
    if (removed.has(branch.id)) continue
    for (let i = 1; i < branch.sections.length; i++) {
      const a = branch.sections[i - 1]?.origin
      const b = branch.sections[i]?.origin
      if (a && b)
        segments.push([
          [a.x, a.y],
          [b.x, b.y],
        ])
    }
  }
  return silhouette({required, segments, cell, margin})
}

/** Number of leaves on each branch including everything growing from it. */
function leafCounts(model: TreeModel): number[] {
  const own = new Array<number>(model.branches.length).fill(0)
  for (const leaf of model.leaves)
    own[leaf.branch] = (own[leaf.branch] ?? 0) + 1
  // Children always come after their parent, so walk backwards.
  const total = [...own]
  for (let id = model.branches.length - 1; id >= 0; id--) {
    const parent = model.branches[id]?.parent
    if (parent !== undefined)
      total[parent] = (total[parent] ?? 0) + (total[id] ?? 0)
  }
  return total
}
