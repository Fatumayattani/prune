import assert from 'node:assert/strict'
import {test} from 'node:test'
import {CHOICES, shapeChoices} from './choices.ts'
import {puzzleForNumber} from './daily.ts'
import {fitsShape} from './score.ts'

test('variant 0 is the original puzzle', () => {
  const original = puzzleForNumber(9)
  const again = puzzleForNumber(9, 0)
  assert.deepEqual(again.solution, original.solution)
  assert.equal(again.variant, 0)
})

test('the vote offers different solvable shapes on the same tree', () => {
  for (const number of [9, 10, 11, 12, 13, 14, 15]) {
    const choices = shapeChoices(number)
    assert.equal(choices.length, CHOICES, `puzzle ${number}`)
    assert.equal(choices[0]?.variant, 0)
    const trees = new Set(choices.map(c => c.model.leaves.length))
    assert.equal(trees.size, 1, 'same tree for every choice')
    const solutions = new Set(choices.map(c => [...c.solution].sort().join()))
    assert.equal(solutions.size, CHOICES)
    for (const choice of choices) {
      assert.ok(fitsShape(choice.model, choice.solution, choice.shape))
    }
  }
})
