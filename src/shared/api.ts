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

/** A top player's pruned tree, for the grove on the result card. */
export type GroveEntry = {username: string; points: number; cuts: number[]}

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
  /** The top players' trees. Empty until you have a result, so no spoilers. */
  grove: GroveEntry[]
}

/** Today's standing, plus which outline won the vote for this puzzle. */
export type GetTodayRsp = Standing & {variant: number}

/** A finished attempt. The server replays the cuts to score it. */
export type SubmitReq = {puzzle: number; cuts: number[]; hintUsed: boolean}
/** official is true only for the player's first result on a puzzle. */
export type SubmitRsp = Standing & {official: boolean}

/** Tomorrow's tree and the outlines players can vote between. */
export type VoteRsp = Omit<Drawing, 'outline'> & {
  puzzle: number
  weekday: string
  species: string
  /** One outline per choice, in the order they're shown. */
  outlines: [x: number, y: number][][]
  votes: number[]
  /** The choice this player voted for, if they have. */
  mine: number | null
}
export type CastVoteReq = {choice: number}

/** Posting your result as a comment on the post. */
export type CommentRsp = {url: string}

/** A flat front view of a puzzle for the post preview, in tree units. */
export type Drawing = {
  /** The target outline. */
  outline: [x: number, y: number][]
  /** Each branch as a line of points with a drawn radius. */
  branches: [x: number, y: number, radius: number][][]
  /** Leaf centres, thinned out on big trees. */
  leaves: [x: number, y: number][]
  /** Drawn leaf radius. */
  leafRadius: number
  /** Leaf colour for this tree, so gold aspens stay gold in the sketch. */
  leafColor: string
}

/** What the post shows before the game opens. */
export type GetPreviewRsp = Drawing & {
  puzzle: number
  /** UTC date as YYYY-MM-DD. */
  date: string
  weekday: string
  species: string
  targetCuts: number
  players: number
  mine: PlayerResult | null
  rank: number | null
}

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  GetToday: 'api/today',
  GetPreview: 'api/preview',
  Submit: 'api/submit',
  Comment: 'api/comment',
  GetVote: 'api/vote',
  CastVote: 'api/vote/cast',
  OnDailyPost: 'internal/cron/daily-post',
  OnAppInstall: 'internal/on/app/install',
  OnMenuNewPost: 'internal/on/menu/new-post',
  OnMenuPinnedPost: 'internal/on/menu/pinned-post',
} as const

export const EndpointMethod = {
  [Endpoint.GetToday]: 'GET',
  [Endpoint.GetPreview]: 'GET',
  [Endpoint.Submit]: 'POST',
  [Endpoint.Comment]: 'POST',
  [Endpoint.GetVote]: 'GET',
  [Endpoint.CastVote]: 'POST',
  [Endpoint.OnDailyPost]: 'POST',
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnMenuNewPost]: 'POST',
  [Endpoint.OnMenuPinnedPost]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}
