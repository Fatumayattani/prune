import assert from 'node:assert/strict'
import {test} from 'node:test'
import {playablePuzzle, postPuzzle, postTitle, postVariant} from './post.ts'
import {puzzleForNumber} from './puzzle/daily.ts'

test('reads the puzzle number from post data', () => {
  assert.equal(postPuzzle({puzzle: 9}), 9)
  assert.equal(postPuzzle({puzzle: '9'}), undefined)
  assert.equal(postPuzzle({puzzle: 9.5}), undefined)
  assert.equal(postPuzzle(undefined), undefined)
})

test('a post plays its own puzzle until it is older than yesterday', () => {
  assert.equal(playablePuzzle({puzzle: 10}, 10), 10)
  assert.equal(playablePuzzle({puzzle: 9}, 10), 9)
  assert.equal(playablePuzzle({puzzle: 8}, 10), 10)
  assert.equal(playablePuzzle({puzzle: 11}, 10), 10)
  assert.equal(playablePuzzle(undefined, 10), 10)
})

test('post title names the day, tree and target', () => {
  const puzzle = puzzleForNumber(9)
  assert.equal(
    postTitle(puzzle),
    `Prune #9 · ${puzzle.weekday} ${puzzle.species[0]?.toUpperCase()}${puzzle.species.slice(1)} · target ${puzzle.targetCuts} cuts`,
  )
})

test('reads the voted-in outline from post data', () => {
  assert.equal(postVariant({puzzle: 9, variant: 2}), 2)
  assert.equal(postVariant({puzzle: 9}), undefined)
  assert.equal(postVariant(null), undefined)
})
