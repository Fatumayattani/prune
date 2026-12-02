// The post preview's drawing, built once per puzzle and kept in memory.

import type {Drawing} from '../shared/api.ts'
import type {Puzzle} from '../shared/puzzle/daily.ts'
import {sketch} from '../shared/puzzle/sketch.ts'

const cache = new Map<string, Drawing>()

export function drawing(puzzle: Puzzle): Drawing {
  const key = `${puzzle.number}:${puzzle.variant}`
  const saved = cache.get(key)
  if (saved) return saved
  const result = sketch(puzzle)
  cache.set(key, result)
  if (cache.size > 3) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  return result
}
