// Tomorrow's outline is up to the players. People who finished today vote
// between three outlines for tomorrow's tree. When tomorrow starts, the one
// with the most votes is locked in (ties and no votes go to the first).
//   votes:<puzzle>    hash    choice index -> vote count
//   voters:<puzzle>   hash    userId -> choice index (one vote each)
//   variant:<puzzle>  string  the variant that was locked in

import {redis} from '@devvit/web/server'
import type {VoteRsp} from '../shared/api.ts'
import {shapeChoices} from '../shared/puzzle/choices.ts'
import type {Puzzle} from '../shared/puzzle/daily.ts'
import {sketch} from '../shared/puzzle/sketch.ts'
import {cachedPuzzle} from './check.ts'

const votesKey = (puzzle: number): string => `votes:${puzzle}`
const votersKey = (puzzle: number): string => `voters:${puzzle}`
const variantKey = (puzzle: number): string => `variant:${puzzle}`

const choiceCache = new Map<number, Puzzle[]>()

/** The outlines on offer for a day, built once and kept in memory. */
export function choicesFor(number: number): Puzzle[] {
  let choices = choiceCache.get(number)
  if (!choices) {
    choices = shapeChoices(number)
    choiceCache.set(number, choices)
    const oldest = choiceCache.keys().next().value
    if (choiceCache.size > 3 && oldest !== undefined) {
      choiceCache.delete(oldest)
    }
  }
  return choices
}

/**
 * The variant a puzzle is played with. Decided the first time it's asked
 * for on or after its day, then saved so it never changes.
 */
export async function chosenVariant(
  number: number,
  today: number,
): Promise<number> {
  if (number > today) return 0
  const saved = await redis.get(variantKey(number))
  if (saved !== undefined) return Number(saved)

  const votes = await redis.hGetAll(votesKey(number))
  let winner = 0
  if (Object.keys(votes).length > 0) {
    let most = 0
    choicesFor(number).forEach((choice, index) => {
      const count = Number(votes[index] ?? 0)
      if (count > most) {
        most = count
        winner = choice.variant
      }
    })
  }
  // NX so two requests at midnight can't lock in different outlines.
  await redis.set(variantKey(number), String(winner), {nx: true})
  return Number((await redis.get(variantKey(number))) ?? winner)
}

/** The puzzle as it's played: today's tree with the voted-in outline. */
export async function puzzleFor(
  number: number,
  today: number,
): Promise<Puzzle> {
  return cachedPuzzle(number, await chosenVariant(number, today))
}

/** The vote for a puzzle that hasn't started yet, as this player sees it. */
export async function voteFor(
  number: number,
  userId: string,
): Promise<VoteRsp> {
  const choices = choicesFor(number)
  const [votes, mine] = await Promise.all([
    redis.hGetAll(votesKey(number)),
    redis.hGet(votersKey(number), userId),
  ])
  const first = choices[0]
  if (!first) throw Error(`no outline choices for puzzle ${number}`)
  const {branches, leaves, leafRadius, leafColor} = sketch(first)
  return {
    puzzle: number,
    weekday: first.weekday,
    species: first.species,
    branches,
    leaves,
    leafRadius,
    leafColor,
    outlines: choices.map(choice => sketch(choice).outline),
    votes: choices.map((_, index) => Number(votes[index] ?? 0)),
    mine: mine === undefined ? null : Number(mine),
  }
}

/** Records the player's vote. Returns false if they already voted. */
export async function castVote(
  number: number,
  userId: string,
  choice: number,
): Promise<boolean> {
  const added = await redis.hSetNX(votersKey(number), userId, String(choice))
  if (!added) return false
  await redis.hIncrBy(votesKey(number), String(choice), 1)
  return true
}
