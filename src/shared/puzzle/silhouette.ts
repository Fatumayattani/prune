// Builds a smooth, organic target shape from the silhouette of a tree,
// seen from the front. Points are stamped onto a grid, the blob is grown
// by a margin, holes are filled, and the outer edge is traced and rounded.

import {contains, type Point2, type Shape} from './shape.ts'

export type SilhouetteInput = {
  /** Points that must end up inside the shape (leaf centres). */
  readonly required: readonly Point2[]
  /** Line segments that join the blob together (branches). */
  readonly segments: readonly (readonly [Point2, Point2])[]
  /** Grid cell size in tree units. */
  readonly cell: number
  /** How many cells to grow the blob by. */
  readonly margin: number
}

export function silhouette(input: SilhouetteInput): Shape | undefined {
  const {cell, margin} = input
  const all = [...input.required, ...input.segments.flat()]
  if (all.length === 0) return undefined
  const pad = (margin + 3) * cell
  const minX = Math.min(...all.map(p => p[0])) - pad
  const minY = Math.min(...all.map(p => p[1])) - pad
  const maxX = Math.max(...all.map(p => p[0])) + pad
  const maxY = Math.max(...all.map(p => p[1])) + pad
  const width = Math.ceil((maxX - minX) / cell)
  const height = Math.ceil((maxY - minY) / cell)
  let grid: Uint8Array = new Uint8Array(width * height)

  const stamp = (x: number, y: number) => {
    const i = Math.floor((x - minX) / cell)
    const j = Math.floor((y - minY) / cell)
    if (i >= 0 && j >= 0 && i < width && j < height) grid[j * width + i] = 1
  }
  for (const [x, y] of input.required) stamp(x, y)
  for (const [a, b] of input.segments) {
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 2)),
    )
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      stamp(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    }
  }

  grid = dilate(grid, width, height, margin)
  fillHoles(grid, width, height)

  const loop = outerLoop(grid, width, height)
  if (!loop) return undefined
  const world: Point2[] = loop.map(([gx, gy]) => [
    minX + gx * cell,
    minY + gy * cell,
  ])
  // The traced edge is stair-stepped along grid cells. Averaging each point
  // with its neighbours irons out the steps into a flowing brush-like line.
  // Smoothing can pull the edge in slightly, so fall back to gentler
  // smoothing if it would leave any required point outside.
  for (const smooth of [
    chaikin(relax(world, 3, 3)),
    chaikin(relax(world, 1, 2)),
    chaikin(chaikin(world)),
  ]) {
    const shape = {points: simplify(smooth, cell * 0.15)}
    if (input.required.every(p => contains(shape, p))) return shape
  }
  return undefined
}

function dilate(
  grid: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  if (radius <= 0) return grid
  const out = new Uint8Array(grid.length)
  const offsets: [number, number][] = []
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy <= radius * radius + radius) offsets.push([dx, dy])
    }
  }
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      if (!grid[j * width + i]) continue
      for (const [dx, dy] of offsets) {
        const x = i + dx
        const y = j + dy
        if (x >= 0 && y >= 0 && x < width && y < height) out[y * width + x] = 1
      }
    }
  }
  return out
}

/** Fills every empty cell that can't be reached from the grid's edge. */
function fillHoles(grid: Uint8Array, width: number, height: number): void {
  const outside = new Uint8Array(grid.length)
  const stack: number[] = []
  for (let i = 0; i < width; i++) stack.push(i, (height - 1) * width + i)
  for (let j = 0; j < height; j++) stack.push(j * width, j * width + width - 1)
  for (let k = stack.pop(); k !== undefined; k = stack.pop()) {
    if (outside[k] || grid[k]) continue
    outside[k] = 1
    const i = k % width
    const j = (k - i) / width
    if (i > 0) stack.push(k - 1)
    if (i < width - 1) stack.push(k + 1)
    if (j > 0) stack.push(k - width)
    if (j < height - 1) stack.push(k + width)
  }
  for (let k = 0; k < grid.length; k++) if (!outside[k]) grid[k] = 1
}

type Vertex = readonly [number, number]

/**
 * Traces the boundary of the filled cells as loops with the filled side on
 * the left, and returns the biggest one (the outer edge).
 */
function outerLoop(
  grid: Uint8Array,
  width: number,
  height: number,
): Vertex[] | undefined {
  const filled = (i: number, j: number) =>
    i >= 0 && j >= 0 && i < width && j < height && grid[j * width + i] === 1
  const key = (x: number, y: number) => y * (width + 1) + x
  const edges = new Map<number, Vertex[]>()
  const add = (from: Vertex, to: Vertex) => {
    const k = key(from[0], from[1])
    const list = edges.get(k) ?? []
    list.push(to)
    edges.set(k, list)
  }
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      if (!filled(i, j)) continue
      if (!filled(i, j - 1)) add([i, j], [i + 1, j])
      if (!filled(i + 1, j)) add([i + 1, j], [i + 1, j + 1])
      if (!filled(i, j + 1)) add([i + 1, j + 1], [i, j + 1])
      if (!filled(i - 1, j)) add([i, j + 1], [i, j])
    }
  }

  let best: Vertex[] | undefined
  let bestArea = 0
  for (const [startKey, targets] of edges) {
    while (targets.length > 0) {
      const sx = startKey % (width + 1)
      const start: Vertex = [sx, (startKey - sx) / (width + 1)]
      const loop: Vertex[] = [start]
      let prev = start
      let next = targets.pop()
      while (next && !(next[0] === start[0] && next[1] === start[1])) {
        loop.push(next)
        const options = edges.get(key(next[0], next[1]))
        const chosen = options ? takeRightmost(options, prev, next) : undefined
        prev = next
        next = chosen
      }
      const area = signedArea(loop)
      if (area > bestArea) {
        bestArea = area
        best = loop
      }
    }
  }
  return best
}

/** At a corner with two ways out, turn right so separate blobs stay apart. */
function takeRightmost(
  options: Vertex[],
  prev: Vertex,
  here: Vertex,
): Vertex | undefined {
  const dx = here[0] - prev[0]
  const dy = here[1] - prev[1]
  let bestIndex = 0
  let bestTurn = Number.POSITIVE_INFINITY
  options.forEach((option, index) => {
    const ox = option[0] - here[0]
    const oy = option[1] - here[1]
    const turn = dx * oy - dy * ox // > 0 left, < 0 right, 0 straight
    if (turn < bestTurn) {
      bestTurn = turn
      bestIndex = index
    }
  })
  return options.splice(bestIndex, 1)[0]
}

function signedArea(points: readonly Vertex[]): number {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    if (a && b) area += a[0] * b[1] - b[0] * a[1]
  }
  return area / 2
}

/**
 * Moves every point towards the average of the points `reach` steps either
 * side of it, `passes` times over. Smooths a closed polygon.
 */
function relax(
  points: readonly Point2[],
  reach: number,
  passes: number,
): Point2[] {
  let current = [...points]
  const n = current.length
  for (let pass = 0; pass < passes; pass++) {
    const next: Point2[] = []
    for (let i = 0; i < n; i++) {
      let x = 0
      let y = 0
      for (let k = -reach; k <= reach; k++) {
        const p = current[(i + k + n) % n]
        if (!p) continue
        x += p[0]
        y += p[1]
      }
      const count = reach * 2 + 1
      next.push([x / count, y / count])
    }
    current = next
  }
  return current
}

/** One round of corner cutting: rounds a closed polygon. */
function chaikin(points: readonly Point2[]): Point2[] {
  const out: Point2[] = []
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    if (!a || !b) continue
    out.push(
      [0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]],
      [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]],
    )
  }
  return out
}

/**
 * Douglas-Peucker simplification of a closed polygon: drops points that are
 * within `tolerance` of the line between their neighbours. Keeps the shape
 * fast to test against without visibly changing it.
 */
function simplify(points: readonly Point2[], tolerance: number): Point2[] {
  if (points.length < 8) return [...points]
  // Split the loop at its two farthest-apart points and simplify each half.
  let far = 0
  let farDistance = 0
  const first = points[0]
  if (!first) return [...points]
  points.forEach((p, i) => {
    const d = Math.hypot(p[0] - first[0], p[1] - first[1])
    if (d > farDistance) {
      farDistance = d
      far = i
    }
  })
  const a = simplifyOpen(points.slice(0, far + 1), tolerance)
  const b = simplifyOpen([...points.slice(far), first], tolerance)
  return [...a.slice(0, -1), ...b.slice(0, -1)]
}

function simplifyOpen(points: readonly Point2[], tolerance: number): Point2[] {
  const start = points[0]
  const end = points[points.length - 1]
  if (!start || !end || points.length < 3) return [...points]
  let index = 0
  let max = 0
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]
    if (!p) continue
    const d = distanceToLine(p, start, end)
    if (d > max) {
      max = d
      index = i
    }
  }
  if (max <= tolerance) return [start, end]
  const left = simplifyOpen(points.slice(0, index + 1), tolerance)
  const right = simplifyOpen(points.slice(index), tolerance)
  return [...left.slice(0, -1), ...right]
}

function distanceToLine(p: Point2, a: Point2, b: Point2): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length = Math.hypot(dx, dy)
  if (length === 0) return Math.hypot(p[0] - a[0], p[1] - a[1])
  return Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / length
}
