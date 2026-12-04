import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo, Server} from 'node:net'
import {after, before, beforeEach, test} from 'node:test'
import {type Context, reddit, redis, runWithContext} from '@devvit/web/server'
import {
  Endpoint,
  type ErrorRsp,
  type GetPreviewRsp,
  type GetTodayRsp,
  type SubmitReq,
  type SubmitRsp,
  type VoteRsp,
} from '../shared/api.ts'
import {MAX_LEAVES} from '../shared/puzzle/sketch.ts'
import {cachedPuzzle, todayNumber} from './check.ts'
import {onReq} from './server.ts'
import {choicesFor, chosenVariant} from './shapes.ts'

// A small in-memory Redis covering the calls the server makes.
const strings = new Map<string, string>()
const hashes = new Map<string, Map<string, string>>()
const zsets = new Map<string, Map<string, number>>()
function hash(key: string): Map<string, string> {
  let found = hashes.get(key)
  if (!found) {
    found = new Map()
    hashes.set(key, found)
  }
  return found
}
function zset(key: string): Map<string, number> {
  let found = zsets.get(key)
  if (!found) {
    found = new Map()
    zsets.set(key, found)
  }
  return found
}

const MOCKED = [
  'get',
  'set',
  'hSetNX',
  'hGet',
  'hGetAll',
  'hMGet',
  'hSet',
  'hDel',
  'hIncrBy',
  'zAdd',
  'zCard',
  'zRange',
] as const
const original = Object.fromEntries(
  MOCKED.map(name => [name, redis[name].bind(redis)]),
)

const realReddit = {
  submitCustomPost: reddit.submitCustomPost.bind(reddit),
  setUserFlair: reddit.setUserFlair.bind(reddit),
  submitComment: reddit.submitComment.bind(reddit),
}
/** Every post the server tried to create, newest last. */
const posted: Parameters<typeof reddit.submitCustomPost>[0][] = []
let stickied = 0
const flairs: Parameters<typeof reddit.setUserFlair>[0][] = []
const comments: Parameters<typeof reddit.submitComment>[0][] = []

let server: Server
let serverURL: string

before(async () => {
  redis.get = async key => strings.get(key)
  redis.set = async (key, value, options) => {
    if (options?.nx && strings.has(key)) return ''
    strings.set(key, value)
    return 'OK'
  }
  redis.hIncrBy = async (key, field, value) => {
    const next = Number(hash(key).get(field) ?? 0) + value
    hash(key).set(field, String(next))
    return next
  }
  reddit.submitCustomPost = async opts => {
    posted.push(opts)
    const id = `t3_post${posted.length}`
    return {
      id,
      url: `https://reddit.com/r/test/comments/${id}`,
      sticky: async () => {
        stickied += 1
      },
    } as unknown as Awaited<ReturnType<typeof reddit.submitCustomPost>>
  }
  reddit.setUserFlair = async opts => {
    flairs.push(opts)
  }
  reddit.submitComment = async opts => {
    comments.push(opts)
    return {url: `https://reddit.com/c/${comments.length}`} as Awaited<
      ReturnType<typeof reddit.submitComment>
    >
  }
  redis.hMGet = async (key, fields) =>
    fields.map(field => hash(key).get(field) ?? null)
  redis.hDel = async (key, fields) => {
    let removed = 0
    for (const field of fields) if (hash(key).delete(field)) removed++
    return removed
  }
  redis.hSetNX = async (key, field, value) => {
    if (hash(key).has(field)) return 0
    hash(key).set(field, value)
    return 1
  }
  redis.hGet = async (key, field) => hash(key).get(field)
  redis.hGetAll = async key => Object.fromEntries(hash(key))
  redis.hSet = async (key, values) => {
    for (const [field, value] of Object.entries(values)) {
      hash(key).set(field, value)
    }
    return Object.keys(values).length
  }
  redis.zAdd = async (key, ...members) => {
    for (const {member, score} of members) zset(key).set(member, score)
    return members.length
  }
  redis.zCard = async key => zset(key).size
  redis.zRange = async (key, start, stop, options) => {
    const all = [...zset(key)]
      .map(([member, score]) => ({member, score}))
      .sort((a, b) => a.score - b.score)
    if (options?.by === 'score') {
      return all.filter(m => m.score >= +start && m.score <= +stop)
    }
    if (options?.reverse) all.reverse()
    return all.slice(+start, +stop + 1)
  }

  // Tests pick the player and the post's puzzle with headers. No user
  // header means logged out; no puzzle header means a post without data.
  server = createServer(async (req, rsp) => {
    const userId = req.headers['x-user-id']
    const username = req.headers['x-username']
    const puzzle = req.headers['x-post-puzzle']
    await runWithContext(
      {
        appName: 'prunedaily',
        subredditName: 'prunedaily_dev',
        postId: 't3_123',
        postData: puzzle ? {puzzle: Number(puzzle)} : undefined,
        userId,
        username,
      } as unknown as Context,
      () => onReq(req, rsp),
    )
  })
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const info = server.address() as AddressInfo
  serverURL = `http://127.0.0.1:${info.port}`
})

after(async () => {
  Object.assign(redis, original)
  Object.assign(reddit, realReddit)
  if (!server.listening) return
  await new Promise<void>((resolve, reject) => {
    server.close(err => (err ? reject(err) : resolve()))
  })
})

beforeEach(() => {
  strings.clear()
  hashes.clear()
  zsets.clear()
  posted.length = 0
  stickied = 0
  flairs.length = 0
  comments.length = 0
})

const ALICE = {'x-user-id': 't2_alice', 'x-username': 'alice'}
const BOB = {'x-user-id': 't2_bob', 'x-username': 'bob'}

function solved(puzzle = todayNumber(), hintUsed = false): SubmitReq {
  return {puzzle, cuts: [...cachedPuzzle(puzzle).solution], hintUsed}
}

async function submit(
  req: unknown,
  headers: Record<string, string> = ALICE,
): Promise<Response> {
  return fetch(`${serverURL}/${Endpoint.Submit}`, {
    body: JSON.stringify(req),
    headers: {'Content-Type': 'application/json', ...headers},
    method: 'POST',
  })
}

test('today before anyone plays', async () => {
  const rsp = await fetch(`${serverURL}/${Endpoint.GetToday}`, {
    headers: ALICE,
  })
  assert.equal(rsp.status, 200)
  assert.deepEqual<GetTodayRsp>(await rsp.json(), {
    puzzle: todayNumber(),
    username: 'alice',
    mine: null,
    rank: null,
    players: 0,
    streak: 0,
    bestStreak: 0,
    top: [],
    grove: [],
    variant: 0,
  })
})

test('first result is official and ranked', async () => {
  const rsp = await submit(solved())
  assert.equal(rsp.status, 200)
  const body: SubmitRsp = await rsp.json()
  assert.equal(body.official, true)
  assert.equal(body.rank, 1)
  assert.equal(body.players, 1)
  assert.equal(body.streak, 1)
  assert.ok(body.mine && body.mine.points > 0)
  assert.deepEqual(body.top, [{username: 'alice', points: body.mine.points}])
})

test('a replay is practice and keeps the first result', async () => {
  const first: SubmitRsp = await (await submit(solved())).json()
  const replay: SubmitRsp = await (await submit(solved(undefined, true))).json()
  assert.equal(replay.official, false)
  assert.deepEqual(replay.mine, first.mine)
  assert.equal(replay.players, 1)
  assert.equal(replay.streak, 1)
})

test('the server scores the hint, not the client', async () => {
  const clean: SubmitRsp = await (await submit(solved())).json()
  const hinted: SubmitRsp = await (
    await submit(solved(undefined, true), BOB)
  ).json()
  assert.ok(clean.mine && hinted.mine)
  assert.equal(hinted.mine.points, clean.mine.points - 10)
  assert.equal(hinted.rank, 2)
  assert.deepEqual(
    hinted.top.map(entry => entry.username),
    ['alice', 'bob'],
  )
})

test('equal points share a rank', async () => {
  await submit(solved())
  const bob: SubmitRsp = await (await submit(solved(), BOB)).json()
  assert.equal(bob.rank, 1)
  assert.equal(bob.players, 2)
})

test('solving yesterday then today makes a streak of 2', async () => {
  await submit(solved(todayNumber() - 1))
  const today: SubmitRsp = await (await submit(solved())).json()
  assert.equal(today.streak, 2)
  assert.equal(today.bestStreak, 2)
})

test('logged-out players are not ranked', async () => {
  const body: SubmitRsp = await (await submit(solved(), {})).json()
  assert.equal(body.official, false)
  assert.equal(body.mine, null)
  assert.equal(body.players, 0)
})

test('rejects attempts that are not real solutions', async () => {
  const today = todayNumber()
  const cases: unknown[] = [
    {puzzle: today, cuts: [], hintUsed: false},
    {puzzle: today, cuts: [0], hintUsed: false},
    {puzzle: today, cuts: [999999], hintUsed: false},
    {...solved(), puzzle: today + 1},
    {...solved(today - 2), puzzle: today - 2},
    {...solved(), hintUsed: 'no'},
    {...solved(), cuts: 'all'},
    'nonsense',
  ]
  for (const req of cases) {
    const rsp = await submit(req)
    assert.equal(rsp.status, 400, JSON.stringify(req))
    const body: ErrorRsp = await rsp.json()
    assert.equal(body.status, 400)
  }
  assert.equal(zsets.size, 0)
})

test('wrong method', async () => {
  const rsp = await fetch(`${serverURL}/${Endpoint.Submit}`)
  assert.equal(rsp.status, 404)
  assert.deepEqual<ErrorRsp>(await rsp.json(), {
    error: 'not found',
    status: 404,
  })
})

test('404', async () => {
  const rsp = await fetch(serverURL)
  assert.equal(rsp.status, 404)
  assert.deepEqual<ErrorRsp>(await rsp.json(), {
    error: 'not found',
    status: 404,
  })
})

test('the daily job posts each puzzle once', async () => {
  for (let run = 0; run < 3; run++) {
    const rsp = await fetch(`${serverURL}/${Endpoint.OnDailyPost}`, {
      method: 'POST',
    })
    assert.equal(rsp.status, 200)
  }
  assert.equal(posted.length, 1)
  assert.deepEqual(posted[0]?.postData, {puzzle: todayNumber(), variant: 0})
  assert.match(posted[0]?.title ?? '', new RegExp(`^Prune #${todayNumber()} `))
})

test('the menu item opens the existing post instead of a duplicate', async () => {
  const first = await fetch(`${serverURL}/${Endpoint.OnMenuNewPost}`, {
    method: 'POST',
  })
  const second = await fetch(`${serverURL}/${Endpoint.OnMenuNewPost}`, {
    method: 'POST',
  })
  const a = await first.json()
  const b = await second.json()
  assert.equal(posted.length, 1)
  assert.equal(a.navigateTo, b.navigateTo)
  assert.match(b.showToast.text, /already posted/)
})

test('preview draws the post puzzle and who has played', async () => {
  const yesterday = todayNumber() - 1
  await submit(solved(yesterday))
  const rsp = await fetch(`${serverURL}/${Endpoint.GetPreview}`, {
    headers: {...ALICE, 'x-post-puzzle': String(yesterday)},
  })
  assert.equal(rsp.status, 200)
  const body: GetPreviewRsp = await rsp.json()
  const puzzle = cachedPuzzle(yesterday)
  assert.equal(body.puzzle, yesterday)
  assert.equal(body.date, puzzle.date)
  assert.equal(body.targetCuts, puzzle.targetCuts)
  assert.equal(body.players, 1)
  assert.equal(body.rank, 1)
  assert.equal(body.outline.length, puzzle.shape.points.length)
  assert.equal(body.branches.length, puzzle.model.branches.length)
  assert.ok(body.leaves.length > 0 && body.leaves.length <= MAX_LEAVES)
})

test('an old post plays today', async () => {
  const rsp = await fetch(`${serverURL}/${Endpoint.GetToday}`, {
    headers: {...ALICE, 'x-post-puzzle': '1'},
  })
  const body: GetTodayRsp = await rsp.json()
  assert.equal(body.puzzle, todayNumber())
})

test('an official result sets streak flair', async () => {
  await submit(solved(todayNumber() - 1))
  await submit(solved())
  await submit(solved())
  assert.equal(flairs.length, 2)
  assert.equal(flairs[1]?.username, 'alice')
  assert.equal(flairs[1]?.subredditName, 'prunedaily_dev')
  assert.match(flairs[1]?.text ?? '', /2-day/)
})

test('the grove stays hidden until you have played', async () => {
  await submit(solved())
  const before: GetTodayRsp = await (
    await fetch(`${serverURL}/${Endpoint.GetToday}`, {headers: BOB})
  ).json()
  assert.deepEqual(before.grove, [])

  const after: SubmitRsp = await (await submit(solved(), BOB)).json()
  assert.deepEqual(after.grove.map(entry => entry.username).sort(), [
    'alice',
    'bob',
  ])
  assert.deepEqual(after.grove[0]?.cuts, [
    ...cachedPuzzle(todayNumber()).solution,
  ])
})

test('sharing posts your saved result once', async () => {
  const share = (): Promise<Response> =>
    fetch(`${serverURL}/${Endpoint.Comment}`, {method: 'POST', headers: ALICE})

  assert.equal((await share()).status, 409)
  await submit(solved())
  const first = await share()
  assert.equal(first.status, 200)
  assert.equal(comments.length, 1)
  assert.equal(comments[0]?.id, 't3_123')
  assert.equal(comments[0]?.runAs, 'USER')
  const text = comments[0] && 'text' in comments[0] ? comments[0].text : ''
  assert.match(text, new RegExp(`^Prune #${todayNumber()} `))
  assert.equal((await share()).status, 409)
  assert.equal(comments.length, 1)
})

const vote = (
  headers: Record<string, string>,
  choice?: number,
): Promise<Response> =>
  choice === undefined
    ? fetch(`${serverURL}/${Endpoint.GetVote}`, {headers})
    : fetch(`${serverURL}/${Endpoint.CastVote}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', ...headers},
        body: JSON.stringify({choice}),
      })

test('only players who finished today can vote', async () => {
  assert.equal((await vote(ALICE)).status, 403)
  assert.equal((await vote(ALICE, 1)).status, 403)
  assert.equal((await vote({}, 1)).status, 401)
})

test('each player gets one vote for tomorrow', async () => {
  await submit(solved())
  const ballot: VoteRsp = await (await vote(ALICE)).json()
  assert.equal(ballot.puzzle, todayNumber() + 1)
  assert.equal(ballot.outlines.length, 3)
  assert.deepEqual(ballot.votes, [0, 0, 0])
  assert.equal(ballot.mine, null)

  const first: VoteRsp = await (await vote(ALICE, 2)).json()
  assert.deepEqual(first.votes, [0, 0, 1])
  assert.equal(first.mine, 2)
  const again: VoteRsp = await (await vote(ALICE, 0)).json()
  assert.deepEqual(again.votes, [0, 0, 1])
  assert.equal(again.mine, 2)
  assert.equal((await vote(ALICE, 3)).status, 400)
})

test('the most votes wins and is locked in when the day starts', async () => {
  const day = todayNumber() + 1
  hash(`votes:${day}`).set('1', '2')
  hash(`votes:${day}`).set('2', '5')
  assert.equal(await chosenVariant(day, day - 1), 0, 'not decided yet')
  const winner = choicesFor(day)[2]?.variant
  assert.equal(await chosenVariant(day, day), winner)
  hash(`votes:${day}`).set('1', '99')
  assert.equal(await chosenVariant(day, day), winner, 'stays locked')
})

test('no votes keeps the original outline', async () => {
  assert.equal(await chosenVariant(todayNumber(), todayNumber()), 0)
})

test('the pinned post plays today and is made once', async () => {
  const pin = (): Promise<Response> =>
    fetch(`${serverURL}/${Endpoint.OnMenuPinnedPost}`, {method: 'POST'})
  const first = await (await pin()).json()
  const second = await (await pin()).json()
  assert.equal(posted.length, 1)
  assert.equal(stickied, 1)
  assert.equal(posted[0]?.postData, undefined, 'no puzzle, so always today')
  assert.equal(first.navigateTo, second.navigateTo)
  assert.match(second.showToast.text, /already up/)
})
