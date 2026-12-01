// Scores a pruned tree against the target shape. Shared so the server can
// check a submitted solution and get exactly the same result.

import * as THREE from 'three'
import {removedBranches} from '../tree/cut.ts'
import type {LeafNode, TreeModel} from '../tree/model.ts'
import {contains, type Point2, type Shape} from './shape.ts'

/** Points lost for every cut over the target number of cuts. */
export const OVER_TARGET_PENALTY = 5
/** Points lost for turning on the hint that shows which leaves stick out. */
export const HINT_PENALTY = 10

export type Score = {
  /** Leaves still on the tree. */
  readonly kept: number
  /** Leaves on the tree before any cuts. */
  readonly total: number
  /** Leaves still on the tree whose centre is outside the shape. */
  readonly outside: number
  /** True when every remaining leaf is inside the shape. */
  readonly fits: boolean
  readonly cuts: number
  readonly targetCuts: number | undefined
  readonly hintUsed: boolean
  /** 0 to 100. Zero until the tree fits. */
  readonly points: number
}

/** The centre of a leaf, where it's checked against the shape. */
export function leafCenter(leaf: LeafNode): THREE.Vector3 {
  return new THREE.Vector3(0, leaf.size / 2, 0)
    .applyEuler(leaf.orientation)
    .add(leaf.origin)
}

const centerCache = new WeakMap<TreeModel, Point2[]>()

/** Front-view leaf centres for a tree, worked out once and reused. */
export function leafCenters2d(model: TreeModel): readonly Point2[] {
  let centers = centerCache.get(model)
  if (!centers) {
    centers = model.leaves.map(leaf => {
      const c = leafCenter(leaf)
      return [c.x, c.y] as const
    })
    centerCache.set(model, centers)
  }
  return centers
}

/** Indices of the remaining leaves that sit outside the shape. */
export function leavesOutside(
  model: TreeModel,
  removed: ReadonlySet<number>,
  shape: Shape,
): Set<number> {
  const centers = leafCenters2d(model)
  const outside = new Set<number>()
  model.leaves.forEach((leaf, index) => {
    if (removed.has(leaf.branch)) return
    const c = centers[index]
    if (c && !contains(shape, c)) outside.add(index)
  })
  return outside
}

/** Whether every remaining leaf is inside the shape. Stops at the first miss. */
export function fitsShape(
  model: TreeModel,
  cuts: readonly number[],
  shape: Shape,
): boolean {
  const removed = removedBranches(model, cuts)
  const centers = leafCenters2d(model)
  for (let i = 0; i < model.leaves.length; i++) {
    const leaf = model.leaves[i]
    const c = centers[i]
    if (!leaf || !c || removed.has(leaf.branch)) continue
    if (!contains(shape, c)) return false
  }
  return true
}

export function score(
  model: TreeModel,
  cuts: readonly number[],
  shape: Shape,
  targetCuts?: number,
  hintUsed: boolean = false,
): Score {
  const removed = removedBranches(model, cuts)
  const total = model.leaves.length
  const kept = model.leaves.filter(leaf => !removed.has(leaf.branch)).length
  const outside = leavesOutside(model, removed, shape).size
  const fits = outside === 0

  let points = 0
  if (fits && total > 0) {
    const overTarget =
      targetCuts === undefined ? 0 : Math.max(0, cuts.length - targetCuts)
    points = Math.max(
      0,
      Math.round((kept / total) * 100) -
        overTarget * OVER_TARGET_PENALTY -
        (hintUsed ? HINT_PENALTY : 0),
    )
  }

  return {
    kept,
    total,
    outside,
    fits,
    cuts: cuts.length,
    targetCuts,
    hintUsed,
    points,
  }
}
