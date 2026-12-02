// One post per puzzle. The scheduled job, the menu item and app install all
// go through here, and a puzzle that's already posted is never posted again.

import {reddit, redis} from '@devvit/web/server'
import {type PrunePostData, postTitle} from '../shared/post.ts'
import {todayNumber} from './check.ts'
import {puzzleFor} from './shapes.ts'

const postKey = (puzzle: number): string => `post:${puzzle}`

export type DailyPost = {url: string; created: boolean}

export async function postPuzzle(number: number): Promise<DailyPost> {
  const saved = await redis.get(postKey(number))
  if (saved) return {url: saved, created: false}

  // Posting locks in the outline the players voted for.
  const puzzle = await puzzleFor(number, todayNumber())
  const postData: PrunePostData = {puzzle: number, variant: puzzle.variant}
  const post = await reddit.submitCustomPost({
    title: postTitle(puzzle),
    postData,
    textFallback: {
      text: `Prune #${number}: snip the bonsai until every leaf fits the outline. Open this post in the Reddit app or on new Reddit to play.`,
    },
  })
  await redis.set(postKey(number), post.url)
  return {url: post.url, created: true}
}
