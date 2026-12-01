import assert from 'node:assert/strict'
import {test} from 'node:test'
import type {Score} from './score.ts'
import {stars} from './stars.ts'

const base: Score = {
  kept: 90,
  total: 100,
  outside: 0,
  fits: true,
  cuts: 3,
  targetCuts: 3,
  hintUsed: false,
  points: 90,
}

test('no stars until the tree fits', () => {
  assert.equal(stars({...base, fits: false, outside: 4}, 0.9), 0)
})

test('one star for fitting with too many cuts', () => {
  assert.equal(stars({...base, cuts: 5}, 0.9), 1)
})

test('two stars within the target but far from the best', () => {
  assert.equal(stars({...base, kept: 70}, 0.9), 2)
})

test('three stars within the target and near the best', () => {
  assert.equal(stars({...base, kept: 88}, 0.9), 3)
})

test('the hint caps it at two stars', () => {
  assert.equal(stars({...base, hintUsed: true}, 0.9), 2)
})
