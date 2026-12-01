import {
  Endpoint,
  type GetTodayRsp,
  type SubmitReq,
  type SubmitRsp,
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
