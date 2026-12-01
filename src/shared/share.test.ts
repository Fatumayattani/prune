import assert from 'node:assert/strict'
import {test} from 'node:test'
import {resultText, starText} from './share.ts'

test('stars always show three places', () => {
  assert.equal(starText(0), '☆☆☆')
  assert.equal(starText(2), '★★☆')
})

test('result text says what was earned', () => {
  const result = {
    points: 71,
    stars: 1 as const,
    cuts: 4,
    kept: 91,
    total: 100,
    hintUsed: true,
  }
  assert.equal(
    resultText(8, result, 2),
    'Prune #8 ★☆☆ 71 points · 91% of leaves kept · 4 cuts (target 2) · used the hint',
  )
})
