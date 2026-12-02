import {type Context, context, navigateTo, showToast} from '@devvit/web/client'
import * as THREE from 'three'
import {
  Endpoint,
  type GroveEntry,
  type LeaderboardEntry,
  type Standing,
  type VoteRsp,
} from '../shared/api.ts'
import {playablePuzzle, postVariant} from '../shared/post.ts'
import {
  type Puzzle,
  puzzleForNumber,
  puzzleNumber,
} from '../shared/puzzle/daily.ts'
import {
  HINT_PENALTY,
  leavesOutside,
  OVER_TARGET_PENALTY,
  score,
} from '../shared/puzzle/score.ts'
import {sketch} from '../shared/puzzle/sketch.ts'
import {stars} from '../shared/puzzle/stars.ts'
import {resultText} from '../shared/share.ts'
import {
  remainingLeafCount,
  removedBranches,
  subtree,
} from '../shared/tree/cut.ts'
import {CutHistory} from '../shared/tree/history.ts'
import {
  fetchCastVote,
  fetchSubmit,
  fetchToday,
  fetchVote,
  postAction,
} from './fetch.ts'
import {createStage, type Stage} from './scene/stage.ts'
import {drawSketch} from './sketch.ts'
import {buzz, playChime, playSnip, playThud} from './sound.ts'
import {CutEffects} from './tree/effects.ts'
import {pickBranch} from './tree/pick.ts'
import {stumpPose} from './tree/stump.ts'
import {TreeView} from './tree/view.ts'

// Today's puzzle: cut branches until every leaf is inside the shape, keeping
// as many leaves as you can, ideally within the target number of cuts.
// Tap a branch to select it, tap again to cut. Undo takes back a cut.
// The Hint shows which leaves stick out, for a 10 point penalty.
// When the tree fits there's a chime and the result card opens.
// The first result each day is sent to the server, which replays the cuts,
// ranks it and keeps the streak. Later rounds that day are practice.
// Finishers vote between three outlines for tomorrow's tree.

/** How far from a branch a tap still counts, in CSS pixels. */
const TAP_REACH = 28
/** A press that moves further than this is a drag, not a tap. */
const TAP_SLOP = 10
/** Wait for the cut branch to finish falling before showing the result. */
const RESULT_DELAY_MS = 1100
/** How long the outline glows green when the tree fits. */
const FLASH_MS = 1200
/** Fallback clearances before the title and controls have been laid out. */
const TOP_CLEARANCE_PX = 64
const BOTTOM_CLEARANCE_PX = 140
/** Gap kept between the tree and the title or the controls. */
const FRAME_GAP_PX = 12
/** Remembers that this browser has seen the how-to-play card. */
const INTRO_SEEN_KEY = 'prune:intro-seen'

const INK = new THREE.Color(0x2b2620)
const SUCCESS = new THREE.Color(0x3d8b3d)

const SPECIES_NAMES = {oak: 'Oak', ash: 'Ash', aspen: 'Aspen', pine: 'Pine'}
/** Names for tomorrow's outline choices. */
const LETTERS = ['A', 'B', 'C']

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id)
  if (!found) throw Error(`missing #${id}`)
  return found as T
}

const canvas = element<HTMLCanvasElement>('scene')
const title = element<HTMLParagraphElement>('title')
const hint = element<HTMLParagraphElement>('hint')
const undoButton = element<HTMLButtonElement>('undo')
const cutsLabel = element<HTMLSpanElement>('cuts')
const doneButton = element<HTMLButtonElement>('done')
const hintButton = element<HTMLButtonElement>('hint-button')
const hud = element<HTMLDivElement>('hud')
const helpButton = element<HTMLButtonElement>('help')
const intro = element<HTMLDivElement>('intro')
const introStartButton = element<HTMLButtonElement>('intro-start')
const resultCard = element<HTMLDivElement>('result-card')
const result = element<HTMLDivElement>('result')
const resultTitle = element<HTMLHeadingElement>('result-title')
const resultStars = element<HTMLParagraphElement>('result-stars')
const resultNote = element<HTMLParagraphElement>('result-note')
const resultPoints = element<HTMLParagraphElement>('result-points')
const resultBreakdown = element<HTMLParagraphElement>('result-breakdown')
const resultKept = element<HTMLElement>('result-kept')
const resultCuts = element<HTMLElement>('result-cuts')
const resultBest = element<HTMLElement>('result-best')
const resultRank = element<HTMLParagraphElement>('result-rank')
const resultTop = element<HTMLOListElement>('result-top')
const groveSection = element<HTMLDivElement>('grove')
const groveTrees = element<HTMLDivElement>('grove-trees')
const community = element<HTMLDivElement>('community')
const shareButton = element<HTMLButtonElement>('share-comment')
const voteSection = element<HTMLDivElement>('vote')
const voteChoices = element<HTMLDivElement>('vote-choices')
const voteNote = element<HTMLParagraphElement>('vote-note')
const joinPrompt = element<HTMLDivElement>('join-prompt')
const joinText = element<HTMLParagraphElement>('join-text')
const joinButton = element<HTMLButtonElement>('join')
const keepTrimmingButton = element<HTMLButtonElement>('keep-trimming')
const startOverButton = element<HTMLButtonElement>('start-over')

/** The subreddit this post is in; undefined when testing outside Reddit. */
const subreddit = (context as Context | undefined)?.subredditName

// Phones get fewer pixels and a smaller shadow map: they look nearly the
// same on a small screen and keep the frame rate up.
const touchScreen = window.matchMedia('(pointer: coarse)').matches
const reduceMotion = window.matchMedia(
  '(prefers-reduced-motion: reduce)',
).matches
const renderer = new THREE.WebGLRenderer({antialias: true, canvas})
renderer.setPixelRatio(Math.min(window.devicePixelRatio, touchScreen ? 1.5 : 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05

const scene = new THREE.Scene()
// Below the table edge: the table's shadowed underside.
scene.background = new THREE.Color(0x3a2618)

// A narrow, distant camera keeps perspective low, so what you see matches
// the flat front view the score uses.
const camera = new THREE.PerspectiveCamera(22, 1, 1, 2000)

// Soft fill from the room, a warm key light from the upper left for shape,
// and a lamp almost straight in front that throws the tree's shadow onto the
// paper screen behind it, close to the outline.
scene.add(new THREE.HemisphereLight(0xfff4e0, 0x5a4632, 1.1))
const keyLight = new THREE.DirectionalLight(0xffe2b8, 1.6)
keyLight.position.set(-40, 60, 50)
scene.add(keyLight)
const lamp = new THREE.DirectionalLight(0xfff1dc, 1.4)
lamp.castShadow = true
lamp.shadow.mapSize.setScalar(touchScreen ? 1024 : 2048)
lamp.shadow.bias = -0.0005
lamp.shadow.normalBias = 0.02
scene.add(lamp, lamp.target)

const effects = new CutEffects(scene, playThud)

let puzzle: Puzzle | undefined
let view: TreeView | undefined
let history: CutHistory | undefined
let stage: Stage | undefined
let selected: number | undefined
/** Whether the hint glow is on right now. */
let hintOn = false
/** Whether the hint was used at all this attempt (it still costs points). */
let hintUsed = false
let wasFitting = false
let resultTimer: ReturnType<typeof setTimeout> | undefined
let flashStarted = -Infinity
/** The server's latest word on where the player stands. */
let standing: Standing | undefined
/** Bumped on every start over, so a slow reply for an old round is dropped. */
let attempt = 0

/** Builds the scene for this post's puzzle with the voted-in outline. */
function loadPuzzle(variant: number): void {
  // Outside Reddit (local testing) there's no context, so it's today's.
  const postData = (context as Context | undefined)?.postData
  puzzle = puzzleForNumber(
    playablePuzzle(postData, puzzleNumber(new Date())),
    variant,
  )

  if (view) {
    scene.remove(view)
    view.dispose()
  }
  view = new TreeView(puzzle.model)
  scene.add(view)

  if (stage) {
    scene.remove(stage.group)
    stage.dispose()
  }
  stage = createStage(view, puzzle.shape)
  scene.add(stage.group)
  effects.floor = stage.floorY
  aimLamp(stage.focus)

  title.innerHTML = ''
  const name = document.createElement('strong')
  name.textContent = `Prune #${puzzle.number}`
  const detail = document.createElement('span')
  detail.textContent = `${puzzle.weekday} · ${SPECIES_NAMES[puzzle.species]}`
  title.append(name, detail)

  startOver()
  frameCamera()
}

function startOver(): void {
  if (!puzzle) return
  history = new CutHistory(puzzle.model)
  attempt += 1
  selected = undefined
  hintOn = false
  hintUsed = false
  wasFitting = false
  clearTimeout(resultTimer)
  result.hidden = true
  refresh()
}

/** Redraws the tree and updates the text and buttons to match the state. */
function refresh(): void {
  if (!view || !history || !puzzle) return
  const selection =
    selected === undefined ? new Set<number>() : subtree(view.model, selected)
  const outside = hintOn
    ? leavesOutside(view.model, history.removed, puzzle.shape)
    : new Set<number>()
  view.show(history.removed, selection, history.cuts, outside)

  const current = score(
    view.model,
    history.cuts,
    puzzle.shape,
    puzzle.targetCuts,
    hintUsed,
  )
  const count = history.cuts.length
  cutsLabel.textContent = `${count} / ${puzzle.targetCuts} cuts`
  cutsLabel.classList.toggle('over', count > puzzle.targetCuts)
  undoButton.disabled = count === 0
  doneButton.hidden = !current.fits
  hintButton.hidden = current.fits
  hintButton.textContent = hintOn ? 'Hide hint' : 'Hint −10'
  hintButton.setAttribute('aria-pressed', String(hintOn))

  if (current.fits && !wasFitting && count > 0) celebrate()
  if (!current.fits) clearTimeout(resultTimer)
  wasFitting = current.fits

  if (selected !== undefined) {
    const before = remainingLeafCount(view.model, history.removed)
    const after = remainingLeafCount(
      view.model,
      new Set([...history.removed, ...selection]),
    )
    hint.textContent = `Tap again to cut · removes ${before - after} leaves`
  } else if (current.fits) {
    hint.textContent = `It fits! ${percent(current.kept / current.total)} of leaves kept`
  } else if (count === 0 && playedToday()) {
    hint.textContent = `Practice round · target ${plural(puzzle.targetCuts, 'cut')}`
  } else if (count === 0) {
    hint.textContent = `Cut until every leaf fits inside the outline · target ${plural(puzzle.targetCuts, 'cut')}`
  } else {
    hint.textContent = `${plural(current.outside, 'leaf', 'leaves')} still outside`
  }
}

/** The moment the tree first fits: chime, green outline, then the result. */
function celebrate(): void {
  playChime()
  flashStarted = performance.now()
  clearTimeout(resultTimer)
  resultTimer = setTimeout(showResult, RESULT_DELAY_MS)
}

function showResult(): void {
  if (!history || !puzzle) return
  const final = score(
    puzzle.model,
    history.cuts,
    puzzle.shape,
    puzzle.targetCuts,
    hintUsed,
  )
  if (!final.fits) return
  const earned = stars(final, puzzle.bestKept)
  resultTitle.textContent = ['', 'It fits!', 'Nicely pruned', 'Masterful'][
    earned
  ] as string
  resultStars.textContent = '★'.repeat(earned) + '☆'.repeat(3 - earned)
  resultStars.setAttribute('aria-label', `${earned} of 3 stars`)
  const beatGardener =
    earned >= 2 && final.kept / final.total > puzzle.bestKept + 0.005
  resultNote.textContent = beatGardener
    ? "You kept more leaves than the gardener's cut!"
    : nextStarTip(earned, final.hintUsed)
  resultPoints.textContent = String(final.points)
  resultBreakdown.textContent = breakdown(final)
  resultKept.textContent = percent(final.kept / final.total)
  resultCuts.textContent = `${final.cuts} (target ${puzzle.targetCuts})`
  resultBest.textContent = `${percent(puzzle.bestKept)} kept`
  result.hidden = false
  resultCard.scrollTop = 0
  resultCard.focus()
  void submitResult()
}

function hideResult(): void {
  result.hidden = true
  canvas.focus()
}

/** The how-to-play card. Opens by itself the first time, then from "?". */
function showIntro(): void {
  intro.hidden = false
  introStartButton.focus()
}

function hideIntro(): void {
  intro.hidden = true
  try {
    localStorage.setItem(INTRO_SEEN_KEY, '1')
  } catch {
    // Storage can be blocked in embedded views; the card just shows again.
  }
  canvas.focus()
}

function introSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

/** True once the player has an official result for the puzzle on screen. */
function playedToday(): boolean {
  return Boolean(standing?.mine && standing.puzzle === puzzle?.number)
}

/** Sends the round to the server and shows the rank it comes back with. */
async function submitResult(): Promise<void> {
  if (!history || !puzzle) return
  const today = puzzleNumber(new Date())
  if (puzzle.number < today - 1 || puzzle.number > today) {
    showStanding('Preview puzzle, not scored')
    return
  }
  showStanding('Saving your result…')
  const sent = attempt
  const rsp = await fetchSubmit({
    puzzle: puzzle.number,
    cuts: [...history.cuts],
    hintUsed,
  })
  if (sent !== attempt) return
  if (!rsp) {
    showStanding("Couldn't reach the leaderboard")
    return
  }
  standing = rsp
  if (!rsp.mine) {
    showStanding('Log in to Reddit to join the leaderboard')
    return
  }
  showGrove(rsp.grove)
  community.hidden = false
  if (puzzle.number === today) void loadVote()
  joinPrompt.hidden = !subreddit
  const place = `#${rsp.rank} of ${rsp.players}`
  const streak = rsp.streak > 1 ? ` · ${rsp.streak}-day streak` : ''
  showStanding(
    rsp.official
      ? `${place} today${streak}`
      : `Practice round · official score ${rsp.mine.points} (${place})`,
    rsp.top,
    rsp.username,
  )
}

/** The top players' pruned trees, side by side. */
function showGrove(grove: readonly GroveEntry[]): void {
  groveSection.hidden = grove.length === 0 || !puzzle
  groveTrees.replaceChildren()
  if (!puzzle) return
  for (const entry of grove) {
    const figure = document.createElement('figure')
    const tree = document.createElement('canvas')
    const caption = document.createElement('figcaption')
    const name = document.createElement('span')
    name.className = 'line'
    name.textContent = `u/${entry.username}`
    const points = document.createElement('span')
    points.className = 'line'
    points.textContent = `${entry.points} pts`
    caption.append(name, points)
    figure.append(tree, caption)
    groveTrees.append(figure)
    drawSketch(
      tree,
      sketch(puzzle, removedBranches(puzzle.model, entry.cuts)),
      {padding: 4, outlineWidth: 1, dash: [3, 3]},
    )
  }
}

/** Tomorrow's outline vote, for players who finished today's tree. */
async function loadVote(): Promise<void> {
  const vote = await fetchVote()
  if (vote) showVote(vote)
}

function showVote(vote: VoteRsp): void {
  voteSection.hidden = false
  const species = SPECIES_NAMES[vote.species as keyof typeof SPECIES_NAMES]
  const voted = vote.mine !== null
  const total = vote.votes.reduce((a, b) => a + b, 0)
  voteNote.textContent = voted
    ? `You picked ${LETTERS[vote.mine ?? 0]}. ${plural(total, 'vote')} so far; the winner grows at midnight UTC.`
    : `Tomorrow is a ${vote.weekday} ${species}. Most votes picks its outline.`
  voteChoices.replaceChildren()
  vote.outlines.forEach((outline, index) => {
    const choice = document.createElement('button')
    choice.type = 'button'
    choice.className = 'choice'
    choice.disabled = voted
    choice.classList.toggle('mine', vote.mine === index)
    choice.setAttribute(
      'aria-label',
      voted
        ? `Outline ${LETTERS[index]}, ${plural(vote.votes[index] ?? 0, 'vote')}`
        : `Vote for outline ${LETTERS[index]}`,
    )
    const tree = document.createElement('canvas')
    const label = document.createElement('span')
    label.textContent = voted
      ? `${LETTERS[index]} · ${vote.votes[index] ?? 0}`
      : (LETTERS[index] ?? '')
    choice.append(tree, label)
    choice.addEventListener('click', () => void castVote(index))
    voteChoices.append(choice)
    drawSketch(
      tree,
      {...vote, outline},
      {
        padding: 4,
        outlineWidth: 2,
        dash: [],
        treeAlpha: 0.3,
        outlineFill: 'rgb(61 107 53 / 0.22)',
      },
    )
  })
}

async function castVote(choice: number): Promise<void> {
  for (const button of voteChoices.querySelectorAll('button')) {
    button.disabled = true
  }
  const vote = await fetchCastVote({choice})
  if (vote) showVote(vote)
  else toast("Couldn't save your vote. Try again")
}

/** Devvit's toast, or the console when testing outside Reddit. */
function toast(text: string): void {
  try {
    showToast(text)
  } catch {
    console.log(text)
  }
}

async function shareInComments(): Promise<void> {
  shareButton.disabled = true
  const status = await postAction(Endpoint.Comment)
  if (status === 200 || status === 409) {
    shareButton.textContent = 'Shared ✓'
    if (status === 200) toast('Posted your result in the comments')
    return
  }
  // Reddit didn't let us post for them, so hand them the text instead.
  shareButton.disabled = false
  const mine = standing?.mine
  if (!mine || !puzzle) return
  try {
    await navigator.clipboard.writeText(
      resultText(puzzle.number, mine, puzzle.targetCuts),
    )
    toast('Copied your result. Paste it in the comments!')
  } catch {
    toast("Couldn't share right now")
  }
}

function showStanding(
  line: string,
  top: readonly LeaderboardEntry[] = [],
  me: string | null = null,
): void {
  resultRank.textContent = line
  resultTop.replaceChildren(
    ...top.map((entry, index) => {
      const item = document.createElement('li')
      const name = document.createElement('span')
      name.textContent = `${index + 1}. u/${entry.username}`
      const points = document.createElement('span')
      points.textContent = String(entry.points)
      item.append(name, points)
      item.classList.toggle('me', entry.username === me)
      return item
    }),
  )
}

/** How the points add up, e.g. "91 leaves kept · −10 extra cuts · −10 hint". */
function breakdown(final: ReturnType<typeof score>): string {
  const parts = [`${Math.round((final.kept / final.total) * 100)} leaves kept`]
  const extra = Math.max(0, final.cuts - (final.targetCuts ?? final.cuts))
  if (extra > 0) parts.push(`−${extra * OVER_TARGET_PENALTY} extra cuts`)
  if (final.hintUsed) parts.push(`−${HINT_PENALTY} hint`)
  return parts.join(' · ')
}

/** One line telling the player how to earn the next star. */
function nextStarTip(earned: number, usedHint: boolean): string {
  if (earned === 1) return 'Fit it within the target cuts for another star'
  if (earned === 2 && usedHint) return 'Solve it without the hint for 3 stars'
  if (earned === 2) return 'Keep more leaves for the third star'
  return 'As good as it gets. Come back tomorrow!'
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

function onTap(x: number, y: number): void {
  if (!view || !history) return
  const rect = canvas.getBoundingClientRect()
  const targets = view
    .targets(camera, rect.width, rect.height, history.removed)
    .filter(target => history?.canCut(target.branch))
  const picked = pickBranch(targets, [x - rect.left, y - rect.top], TAP_REACH)

  if (picked !== undefined && picked === selected) {
    cut(picked)
  } else {
    selected = picked
  }
  refresh()
}

function cut(branchId: number): void {
  if (!view || !history) return
  const falling = new Set(
    [...subtree(view.model, branchId)].filter(id => !history?.removed.has(id)),
  )
  const cutPoint =
    stumpPose(view.model, branchId)?.position ??
    view.model.branches[branchId]?.sections[0]?.origin
  if (!history.cut(branchId) || !cutPoint) return
  selected = undefined

  effects.spawn(
    view.detach(falling),
    cutPoint.clone(),
    view.leafCenters(falling),
    view.leafMaterial,
    view.model.options.leaves.size,
  )
  playSnip()
  buzz()
}

/** Points the shadow lamp at the tree and fits its shadow area around it. */
function aimLamp(focus: THREE.Box3): void {
  const center = focus.getCenter(new THREE.Vector3())
  const size = focus.getSize(new THREE.Vector3())
  const reach = Math.max(size.x, size.y) * 0.9
  lamp.target.position.copy(center)
  lamp.position.copy(center).add(new THREE.Vector3(6, 12, 100))
  const shadow = lamp.shadow.camera
  shadow.left = -reach
  shadow.right = reach
  shadow.top = reach
  shadow.bottom = -reach
  shadow.near = 1
  shadow.far = 300
  shadow.updateProjectionMatrix()
}

/**
 * Fits the tree, pot and outline into the part of the screen between the
 * title and the controls, keeping the camera level so the view stays flat.
 */
function frameCamera(): void {
  if (!stage) return
  const box = stage.focus
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const height = Math.max(1, canvas.clientHeight)
  // Measure the title and controls so the tree uses all the space between.
  const titleBottom = title.getBoundingClientRect().bottom
  const hudTop = hud.getBoundingClientRect().top
  const top = titleBottom > 0 ? titleBottom + FRAME_GAP_PX : TOP_CLEARANCE_PX
  const bottom =
    hudTop > 0 ? height - hudTop + FRAME_GAP_PX : BOTTOM_CLEARANCE_PX
  const usable = Math.max(0.3, (height - top - bottom) / height)
  const halfFov = THREE.MathUtils.degToRad(camera.fov / 2)
  const fit = Math.max(size.y / usable, size.x / (camera.aspect * 0.92))
  const distance = fit / (2 * Math.tan(halfFov)) + size.z / 2
  // Shift the view so the box sits in the middle of the usable area.
  const worldPerPixel = (2 * distance * Math.tan(halfFov)) / height
  const shift = ((bottom - top) / 2) * worldPerPixel
  camera.position.set(center.x, center.y - shift, center.z + distance * 1.05)
  camera.lookAt(center.x, center.y - shift, center.z)
}

function resize(): void {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  frameCamera()
}

let pressStart: {x: number; y: number} | undefined
canvas.addEventListener('pointerdown', event => {
  pressStart = {x: event.clientX, y: event.clientY}
})
canvas.addEventListener('pointerup', event => {
  if (!pressStart) return
  const moved = Math.hypot(
    event.clientX - pressStart.x,
    event.clientY - pressStart.y,
  )
  pressStart = undefined
  if (moved <= TAP_SLOP) onTap(event.clientX, event.clientY)
})
canvas.addEventListener('pointercancel', () => {
  pressStart = undefined
})

undoButton.addEventListener('click', () => {
  history?.undo()
  selected = undefined
  refresh()
})
doneButton.addEventListener('click', showResult)
hintButton.addEventListener('click', () => {
  hintOn = !hintOn
  if (hintOn) hintUsed = true
  refresh()
})
shareButton.addEventListener('click', () => void shareInComments())
keepTrimmingButton.addEventListener('click', hideResult)
startOverButton.addEventListener('click', startOver)
helpButton.addEventListener('click', showIntro)
introStartButton.addEventListener('click', hideIntro)

// Reddit can't join a subreddit for the player, so send them to its page,
// where Reddit's own Join button is.
joinText.textContent = "A new tree grows every day. Don't miss one."
joinButton.textContent = `Join r/${subreddit}`
joinButton.addEventListener('click', () => {
  if (subreddit) navigateTo(`https://www.reddit.com/r/${subreddit}/`)
})

window.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return
  if (!intro.hidden) hideIntro()
  else if (!result.hidden) hideResult()
})

let lastFrame = 0
function animate(time: number): void {
  const dt = lastFrame === 0 ? 0 : (time - lastFrame) / 1000
  lastFrame = time
  // Wind sway is decoration, so it stops for players who ask for less motion.
  view?.update(reduceMotion ? 0 : time / 1000)
  effects.update(dt)
  if (stage) {
    const t = Math.min(1, (performance.now() - flashStarted) / FLASH_MS)
    stage.outline.material.color.copy(SUCCESS).lerp(INK, t)
  }
  renderer.render(scene, camera)
}

/**
 * Asks the server which outline won the vote for this puzzle, then builds
 * the scene. Falls back to the post's saved outline, then the original.
 */
async function start(): Promise<void> {
  const today = await fetchToday()
  standing = today
  const postData = (context as Context | undefined)?.postData
  loadPuzzle(today?.variant ?? postVariant(postData) ?? 0)
  resize()
  renderer.setAnimationLoop(animate)
  if (!introSeen()) showIntro()
}

window.addEventListener('resize', resize)
void start()
