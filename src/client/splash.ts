// The post preview: the day's tree and outline drawn flat in 2D, with who
// has played. It's light on purpose; three.js only loads once you tap Play.

import {requestExpandedMode} from '@devvit/web/client'
import {Endpoint, type GetPreviewRsp} from '../shared/api.ts'
import {drawSketch} from './sketch.ts'

const canvas = document.getElementById('preview') as HTMLCanvasElement
const title = document.getElementById('title') as HTMLHeadingElement
const meta = document.getElementById('meta') as HTMLParagraphElement
const standing = document.getElementById('standing') as HTMLParagraphElement
const startBtn = document.getElementById('start-btn') as HTMLButtonElement
startBtn.addEventListener('click', ev => requestExpandedMode(ev, 'game'))

let preview: GetPreviewRsp | undefined

async function load(): Promise<void> {
  try {
    const rsp = await fetch(Endpoint.GetPreview, {
      headers: {Accept: 'application/json'},
    })
    if (!rsp.ok) throw Error(`HTTP status ${rsp.status}`)
    preview = (await rsp.json()) as GetPreviewRsp
  } catch (err) {
    console.error(`preview failed; ${err instanceof Error ? err.message : err}`)
    return
  }

  const species = preview.species[0]?.toUpperCase() + preview.species.slice(1)
  title.textContent = `Prune #${preview.puzzle}`
  meta.textContent = `${dayText(preview.date)} · ${species} · target ${preview.targetCuts} cuts`
  if (preview.mine) {
    standing.textContent = `You scored ${preview.mine.points} · #${preview.rank} of ${preview.players}`
    startBtn.textContent = 'Play again'
  } else if (preview.players > 0) {
    standing.textContent = `${preview.players} ${preview.players === 1 ? 'gardener has' : 'gardeners have'} pruned this one`
  } else {
    standing.textContent = 'Be the first to prune this one'
  }
  draw()
}

/** "Wed 2 Dec" for a YYYY-MM-DD date. Puzzles change at midnight UTC. */
function dayText(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
}

function draw(): void {
  if (preview)
    drawSketch(canvas, preview, {padding: 16, outlineWidth: 2, dash: [6, 5]})
}

window.addEventListener('resize', draw)
void load()
