import assert from 'node:assert/strict'
import {test} from 'node:test'
import {removedBranches} from '../tree/cut.ts'
import {puzzleForNumber} from './daily.ts'
import {LEAF_COLORS, MAX_LEAVES, sketch} from './sketch.ts'

const puzzle = puzzleForNumber(8)

test('draws every branch and at most MAX_LEAVES leaves', () => {
  const drawing = sketch(puzzle)
  assert.equal(drawing.branches.length, puzzle.model.branches.length)
  assert.equal(drawing.outline.length, puzzle.shape.points.length)
  assert.ok(drawing.leaves.length > 0 && drawing.leaves.length <= MAX_LEAVES)
})

test('leaves out cut branches and their leaves', () => {
  const full = sketch(puzzle)
  const removed = removedBranches(puzzle.model, puzzle.solution)
  const pruned = sketch(puzzle, removed)
  assert.equal(
    pruned.branches.length,
    puzzle.model.branches.length - removed.size,
  )
  assert.ok(pruned.leaves.length < full.leaves.length)
})

test('leaves are drawn in the colour of the species', () => {
  assert.equal(sketch(puzzle).leafColor, LEAF_COLORS[puzzle.species])
  // Puzzle 9 is a Wednesday: a gold aspen.
  const aspen = puzzleForNumber(9)
  assert.equal(aspen.species, 'aspen')
  assert.equal(sketch(aspen).leafColor, LEAF_COLORS.aspen)
  assert.notEqual(LEAF_COLORS.aspen, LEAF_COLORS.oak)
})
