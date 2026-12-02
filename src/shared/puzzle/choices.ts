// The outlines players vote between for tomorrow's tree. Same tree each
// time, different hidden prunings, so each choice is a different shape.

import {type Puzzle, puzzleForNumber} from './daily.ts'

/** How many outlines go to the vote. */
export const CHOICES = 3
/** Variants tried before giving up on finding enough different shapes. */
const MAX_VARIANT = 12

/** Up to CHOICES puzzles for the day, each with a different solution. */
export function shapeChoices(number: number): Puzzle[] {
  const picked: Puzzle[] = []
  const seen = new Set<string>()
  for (let variant = 0; variant <= MAX_VARIANT; variant++) {
    if (picked.length === CHOICES) break
    let puzzle: Puzzle
    try {
      puzzle = puzzleForNumber(number, variant)
    } catch {
      continue
    }
    const key = [...puzzle.solution].sort((a, b) => a - b).join(',')
    if (seen.has(key)) continue
    seen.add(key)
    picked.push(puzzle)
  }
  return picked
}
