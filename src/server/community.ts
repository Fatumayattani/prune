// The social side: streak flair and sharing a result in the comments.
// Comments run as the player, so they need SUBMIT_COMMENT in devvit.json.

import {context, reddit, redis} from '@devvit/web/server'
import {resultText} from '../shared/share.ts'
import {todayNumber} from './check.ts'
import {findResult, type Player} from './scores.ts'
import {puzzleFor} from './shapes.ts'

const FLAIR_BACKGROUND = '#2f5d2a'

const sharedKey = (puzzle: number): string => `shared:${puzzle}`

/** Shows the player's streak next to their name in the subreddit. */
export async function setStreakFlair(
  username: string,
  streak: number,
): Promise<void> {
  const subredditName = context.subredditName
  if (!subredditName || streak < 1) return
  await reddit.setUserFlair({
    subredditName,
    username,
    text: `🌱 ${streak}-day pruning streak`,
    backgroundColor: FLAIR_BACKGROUND,
    textColor: 'light',
  })
}

export type ShareOutcome =
  | {ok: true; url: string}
  | {ok: false; status: 409; error: string}

/** Posts the player's official result on this post, once per puzzle. */
export async function shareResult(
  puzzle: number,
  player: Player,
): Promise<ShareOutcome> {
  const postId = context.postId
  const result = await findResult(puzzle, player.userId)
  if (!postId || !result) {
    return {ok: false, status: 409, error: 'no result to share yet'}
  }
  const first = await redis.hSetNX(sharedKey(puzzle), player.userId, '1')
  if (!first) return {ok: false, status: 409, error: 'already shared'}

  try {
    const {targetCuts} = await puzzleFor(puzzle, todayNumber())
    const comment = await reddit.submitComment({
      id: postId,
      text: resultText(puzzle, result, targetCuts),
      runAs: 'USER',
    })
    return {ok: true, url: comment.url}
  } catch (err) {
    // Let them try again if Reddit said no.
    await redis.hDel(sharedKey(puzzle), [player.userId])
    throw err
  }
}
