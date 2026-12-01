import assert from 'node:assert/strict'
import {test} from 'node:test'
import {MIN_TARGET_CUTS, puzzleForNumber, puzzleNumber} from './daily.ts'
import {fitsShape, score} from './score.ts'

test('puzzle numbers count days from the first puzzle (UTC)', () => {
  assert.equal(puzzleNumber(new Date(Date.UTC(2026, 10, 24, 0, 0))), 1)
  assert.equal(puzzleNumber(new Date(Date.UTC(2026, 10, 24, 23, 59))), 1)
  assert.equal(puzzleNumber(new Date(Date.UTC(2026, 10, 25, 0, 0))), 2)
  assert.equal(puzzleNumber(new Date(Date.UTC(2026, 11, 8))), 15)
})

test('everyone gets the same puzzle on the same day', () => {
  const a = puzzleForNumber(10)
  const b = puzzleForNumber(10)
  assert.deepEqual(a.shape.points, b.shape.points)
  assert.deepEqual(a.solution, b.solution)
  assert.equal(a.targetCuts, b.targetCuts)
})

test('four months of puzzles are all solvable within their target', () => {
  for (let n = 1; n <= 120; n++) {
    const puzzle = puzzleForNumber(n)
    const {model, shape, solution, targetCuts} = puzzle
    assert.ok(targetCuts >= MIN_TARGET_CUTS, `#${n} needs at least 2 cuts`)
    assert.equal(solution.length, targetCuts)

    const result = score(model, solution, shape, targetCuts)
    assert.ok(result.fits, `#${n} hidden solution fits`)
    assert.ok(result.kept > 0, `#${n} keeps some leaves`)
    assert.ok(result.kept < result.total, `#${n} removes some leaves`)
    assert.ok(!fitsShape(model, [], shape), `#${n} needs cutting`)

    for (const cut of solution) {
      const without = solution.filter(other => other !== cut)
      assert.ok(!fitsShape(model, without, shape), `#${n} every cut matters`)
    }
  }
})

test('Sunday asks for more cuts than Monday on average', () => {
  let monday = 0
  let sunday = 0
  for (let n = 1; n <= 56; n++) {
    const puzzle = puzzleForNumber(n)
    if (puzzle.weekday === 'Monday') monday += puzzle.targetCuts
    if (puzzle.weekday === 'Sunday') sunday += puzzle.targetCuts
  }
  assert.ok(sunday > monday)
})
