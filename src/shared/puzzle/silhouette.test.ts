import assert from 'node:assert/strict'
import {test} from 'node:test'
import {contains, type Point2} from './shape.ts'
import {silhouette} from './silhouette.ts'

test('the shape contains every required point', () => {
  const required: Point2[] = []
  for (let x = 0; x <= 10; x++)
    for (let y = 0; y <= 6; y++) required.push([x, y])
  const shape = silhouette({required, segments: [], cell: 1, margin: 1})
  assert.ok(shape)
  for (const p of required) assert.ok(contains(shape, p))
  assert.equal(contains(shape, [30, 30]), false)
})

test('branches join separate clumps into one shape', () => {
  const left: Point2 = [0, 0]
  const right: Point2 = [20, 0]
  const shape = silhouette({
    required: [left, right],
    segments: [[left, right]],
    cell: 1,
    margin: 1,
  })
  assert.ok(shape)
  assert.ok(contains(shape, left))
  assert.ok(contains(shape, right))
  assert.ok(contains(shape, [10, 0]), 'the branch between them is inside')
})
