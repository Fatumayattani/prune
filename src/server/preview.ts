// The post preview's drawing, built once per puzzle and kept in memory.

import type {Drawing} from '../shared/api.ts'
import {sketch} from '../shared/puzzle/sketch.ts'
import {cachedPuzzle} from './check.ts'

const cache = new Map<number, Drawing>()

export function drawing(number: number): Drawing {
  const saved = cache.get(number)
  if (saved) return saved
  const result = sketch(cachedPuzzle(number))
  cache.set(number, result)
  if (cache.size > 3) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  return result
}
