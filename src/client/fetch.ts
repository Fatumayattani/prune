import {
  type CastVoteReq,
  Endpoint,
  type GetTodayRsp,
  type SubmitReq,
  type SubmitRsp,
  type VoteRsp,
} from '../shared/api.ts'

/** Today's standing, or undefined if the server can't be reached. */
export function fetchToday(): Promise<GetTodayRsp | undefined> {
  return request<GetTodayRsp>(Endpoint.GetToday, {
    headers: {Accept: 'application/json'},
  })
}

/** Sends a finished attempt to be checked, ranked and saved. */
export function fetchSubmit(req: SubmitReq): Promise<SubmitRsp | undefined> {
  return request<SubmitRsp>(Endpoint.Submit, {
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    method: 'POST',
    body: JSON.stringify(req),
  })
}

/** Tomorrow's outline vote, or undefined if you can't vote yet. */
export function fetchVote(): Promise<VoteRsp | undefined> {
  return request<VoteRsp>(Endpoint.GetVote, {
    headers: {Accept: 'application/json'},
  })
}

/** Votes for one of tomorrow's outlines and returns the new tally. */
export function fetchCastVote(req: CastVoteReq): Promise<VoteRsp | undefined> {
  return request<VoteRsp>(Endpoint.CastVote, {
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    method: 'POST',
    body: JSON.stringify(req),
  })
}

/** HTTP status of a body-less POST, or 0 if the server can't be reached. */
export async function postAction(endpoint: Endpoint): Promise<number> {
  try {
    const rsp = await fetch(endpoint, {
      headers: {Accept: 'application/json'},
      method: 'POST',
    })
    if (!rsp.ok) console.error(`${endpoint}: HTTP status ${rsp.status}`)
    return rsp.status
  } catch (err) {
    console.error(`HTTP error: ${err instanceof Error ? err.message : err}`)
    return 0
  }
}

async function request<T>(
  endpoint: Endpoint,
  init: RequestInit,
): Promise<T | undefined> {
  let rsp
  try {
    rsp = await fetch(endpoint, init)
  } catch (err) {
    const msg = `HTTP error: ${err instanceof Error ? err.message : err}`
    console.error(msg)
    return
  }

  if (!rsp.ok) {
    const text = await rsp.text().catch(() => '')
    const err = `HTTP status ${rsp.status}: ${rsp.statusText}; ${text}`
    console.error(err)
    return
  }

  return (await rsp.json()) as T
}
