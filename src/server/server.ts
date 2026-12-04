import {once} from 'node:events'
import type {IncomingMessage, ServerResponse} from 'node:http'
import {context} from '@devvit/web/server'
import type {
  PartialJsonValue,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared'
import {
  type CastVoteReq,
  type CommentRsp,
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type GetPreviewRsp,
  type GetTodayRsp,
  type SubmitRsp,
  type VoteRsp,
} from '../shared/api.ts'
import {playablePuzzle} from '../shared/post.ts'
import {checkSubmission, todayNumber} from './check.ts'
import {setStreakFlair, shareResult} from './community.ts'
import {pinPost, postPuzzle} from './posts.ts'
import {drawing} from './preview.ts'
import {findResult, type Player, recordResult, standing} from './scores.ts'
import {
  castVote,
  choicesFor,
  chosenVariant,
  puzzleFor,
  voteFor,
} from './shapes.ts'

type AnyRsp =
  | GetTodayRsp
  | GetPreviewRsp
  | SubmitRsp
  | CommentRsp
  | VoteRsp
  | UiResponse
  | TriggerResponse
  | ErrorRsp

export async function onReq(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  try {
    await route(reqMsg, rspMsg)
  } catch (err) {
    const msg = `server error; ${err instanceof Error ? err.stack : err}`
    console.error(msg)
    writeJson<ErrorRsp>(500, {error: msg, status: 500}, rspMsg)
  }
}

async function route(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  const endpoint = reqMsg.url?.slice(1) as Endpoint
  const method = EndpointMethod[endpoint]

  let rsp: AnyRsp
  if (method !== reqMsg.method) {
    rsp = {error: 'not found', status: 404}
  } else {
    switch (endpoint) {
      case Endpoint.GetToday:
        rsp = await routeGetToday()
        break
      case Endpoint.GetPreview:
        rsp = await routeGetPreview()
        break
      case Endpoint.Submit:
        rsp = await routeSubmit(reqMsg)
        break
      case Endpoint.Comment:
        rsp = await routeComment()
        break
      case Endpoint.GetVote:
        rsp = await routeGetVote()
        break
      case Endpoint.CastVote:
        rsp = await routeCastVote(reqMsg)
        break
      case Endpoint.OnDailyPost:
        rsp = await routeDailyPost()
        break
      case Endpoint.OnMenuNewPost:
        rsp = await routeMenuNewPost()
        break
      case Endpoint.OnMenuPinnedPost:
        rsp = await routeMenuPinnedPost()
        break
      case Endpoint.OnAppInstall:
        rsp = await routeAppInstall()
        break
      default:
        endpoint satisfies never
        rsp = {error: 'not found', status: 404}
        break
    }
  }

  writeJson<PartialJsonValue>('status' in rsp ? rsp.status : 200, rsp, rspMsg)
}

/** The puzzle this post plays right now. */
function currentPuzzle(): number {
  return playablePuzzle(context.postData, todayNumber())
}

async function routeGetToday(): Promise<GetTodayRsp> {
  const number = currentPuzzle()
  const [rsp, variant] = await Promise.all([
    standing(number, currentPlayer()),
    chosenVariant(number, todayNumber()),
  ])
  return {...rsp, variant}
}

async function routeGetPreview(): Promise<GetPreviewRsp> {
  const number = currentPuzzle()
  const puzzle = await puzzleFor(number, todayNumber())
  const {players, mine, rank} = await standing(number, currentPlayer())
  return {
    ...drawing(puzzle),
    puzzle: number,
    date: puzzle.date,
    weekday: puzzle.weekday,
    species: puzzle.species,
    targetCuts: puzzle.targetCuts,
    players,
    mine,
    rank,
  }
}

async function routeSubmit(
  reqMsg: IncomingMessage,
): Promise<SubmitRsp | ErrorRsp> {
  const req = await readJson<unknown>(reqMsg).catch(() => undefined)
  const today = todayNumber()
  const checked = await checkSubmission(req, today, number =>
    puzzleFor(number, today),
  )
  if (!checked.ok) return {error: checked.error, status: 400}

  // Logged-out viewers can play, but only Reddit users are ranked.
  const player = currentPlayer()
  const official = player
    ? await recordResult(checked.puzzle, player, checked.result, checked.cuts)
    : false
  const rsp = {...(await standing(checked.puzzle, player)), official}

  // Flair is a nice extra; a failure there mustn't lose the result.
  if (official && player) {
    await setStreakFlair(player.username, rsp.streak).catch(err =>
      console.error(`flair failed; ${err}`),
    )
  }
  return rsp
}

async function routeComment(): Promise<CommentRsp | ErrorRsp> {
  const player = currentPlayer()
  if (!player) return {error: 'log in to share', status: 401}
  const outcome = await shareResult(currentPuzzle(), player)
  return outcome.ok
    ? {url: outcome.url}
    : {error: outcome.error, status: outcome.status}
}

/**
 * Tomorrow's outline vote. Only players who finished today's tree can see
 * it, so voting means you've played.
 */
async function routeGetVote(): Promise<VoteRsp | ErrorRsp> {
  const player = currentPlayer()
  const today = todayNumber()
  if (!player) return {error: 'log in to vote', status: 401}
  if (!(await findResult(today, player.userId))) {
    return {error: "finish today's tree first", status: 403}
  }
  return voteFor(today + 1, player.userId)
}

async function routeCastVote(
  reqMsg: IncomingMessage,
): Promise<VoteRsp | ErrorRsp> {
  const player = currentPlayer()
  const today = todayNumber()
  if (!player) return {error: 'log in to vote', status: 401}
  const req = await readJson<CastVoteReq>(reqMsg).catch(() => undefined)
  const choice = req?.choice
  if (
    typeof choice !== 'number' ||
    !Number.isInteger(choice) ||
    choice < 0 ||
    choice >= choicesFor(today + 1).length
  ) {
    return {error: 'bad choice', status: 400}
  }
  if (!(await findResult(today, player.userId))) {
    return {error: "finish today's tree first", status: 403}
  }
  await castVote(today + 1, player.userId, choice)
  return voteFor(today + 1, player.userId)
}

function currentPlayer(): Player | undefined {
  const {userId, username} = context
  return userId && username ? {userId, username} : undefined
}

/** Runs every hour; only the first run after midnight UTC posts. */
async function routeDailyPost(): Promise<TriggerResponse> {
  await postPuzzle(todayNumber())
  return {}
}

async function routeMenuNewPost(): Promise<UiResponse> {
  const number = todayNumber()
  const post = await postPuzzle(number)
  const text = post.created
    ? `Posted Prune #${number}.`
    : `Prune #${number} is already posted.`
  return {
    showToast: {text, appearance: 'success'},
    navigateTo: post.url,
  }
}

async function routeMenuPinnedPost(): Promise<UiResponse> {
  const post = await pinPost()
  const text = post.created
    ? 'Pinned "Play today\'s Prune".'
    : 'The "Play today\'s Prune" post is already up.'
  return {
    showToast: {text, appearance: 'success'},
    navigateTo: post.url,
  }
}

async function routeAppInstall(): Promise<TriggerResponse> {
  await postPuzzle(todayNumber())
  return {}
}

async function readJson<T>(reqMsg: IncomingMessage): Promise<T> {
  const chunks: Uint8Array[] = []
  reqMsg.on('data', chunk => chunks.push(chunk))
  await once(reqMsg, 'end')
  return JSON.parse(`${Buffer.concat(chunks)}`)
}

function writeJson<T extends PartialJsonValue>(
  status: number,
  json: Readonly<T>,
  rsp: ServerResponse,
): void {
  const body = JSON.stringify(json)
  const len = Buffer.byteLength(body)
  rsp.writeHead(status, {
    'Content-Length': len,
    'Content-Type': 'application/json',
  })
  rsp.end(body)
}
