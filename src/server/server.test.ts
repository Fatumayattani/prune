import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo, Server} from 'node:net'
import {after, before, beforeEach, test} from 'node:test'
import {type Context, redis, runWithContext} from '@devvit/web/server'
import {
  Endpoint,
  type ErrorRsp,
  type GetTodayRsp,
  type SubmitReq,
  type SubmitRsp,
} from '../shared/api.ts'
import {cachedPuzzle, todayNumber} from './check.ts'
import {onReq} from './server.ts'

// A small in-memory Redis covering the calls the server makes.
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
  'hSetNX',
  'hGet',
  'hGetAll',
  'hSet',
  'zAdd',
  'zCard',
  'zRange',
] as const
const original = Object.fromEntries(
  MOCKED.map(name => [name, redis[name].bind(redis)]),
)

let server: Server
let serverURL: string

before(async () => {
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

  // Tests pick the player with headers; no header means logged out.
  server = createServer(async (req, rsp) => {
    const userId = req.headers['x-user-id']
    const username = req.headers['x-username']
    await runWithContext(
      {
        appName: 'prunedaily',
        postId: 't3_123',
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
  if (!server.listening) return
  await new Promise<void>((resolve, reject) => {
    server.close(err => (err ? reject(err) : resolve()))
  })
})

beforeEach(() => {
  hashes.clear()
  zsets.clear()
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
