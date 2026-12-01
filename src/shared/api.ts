/** Generic error detail for all responses. */
export type ErrorRsp = {error: string; status: number}

/** One player's official result for a puzzle, as checked by the server. */
export type PlayerResult = {
  points: number
  stars: 0 | 1 | 2 | 3
  cuts: number
  kept: number
  total: number
  hintUsed: boolean
}

export type LeaderboardEntry = {username: string; points: number}

/** Where the player stands on one puzzle. */
export type Standing = {
  puzzle: number
  /** Who this standing is for, or null when logged out. */
  username: string | null
  /** The player's official result, or null if they haven't played it. */
  mine: PlayerResult | null
  /** 1 is best. Players on the same points share a rank. */
  rank: number | null
  players: number
  /** Days in a row solved, counting up to this puzzle. */
  streak: number
  bestStreak: number
  top: LeaderboardEntry[]
}

/** Today's standing for the current player. */
export type GetTodayRsp = Standing

/** A finished attempt. The server replays the cuts to score it. */
export type SubmitReq = {puzzle: number; cuts: number[]; hintUsed: boolean}
/** official is true only for the player's first result on a puzzle. */
export type SubmitRsp = Standing & {official: boolean}

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  GetToday: 'api/today',
  Submit: 'api/submit',
  OnAppInstall: 'internal/on/app/install',
  OnMenuNewPost: 'internal/on/menu/new-post',
} as const

export const EndpointMethod = {
  [Endpoint.GetToday]: 'GET',
  [Endpoint.Submit]: 'POST',
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnMenuNewPost]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}
