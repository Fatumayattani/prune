// The post preview: the day's tree and outline drawn flat in 2D, with who
// has played. It's light on purpose; three.js only loads once you tap Play.

import {requestExpandedMode} from '@devvit/web/client'
import {Endpoint, type GetPreviewRsp} from '../shared/api.ts'

const PAPER = '#efe8da'
const INK = '#2b2620'
const BARK = '#5b4030'
const LEAF = 'rgb(95 138 58 / 0.85)'
/** Space around the drawing, in CSS pixels. */
const PADDING = 16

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
  meta.textContent = `${preview.weekday} ${species} · target ${preview.targetCuts} cuts`
  if (preview.mine) {
    standing.textContent = `You scored ${preview.mine.points} · #${preview.rank} of ${preview.players}`
    startBtn.textContent = 'Play again'
  } else if (preview.players > 0) {
    standing.textContent = `${preview.players} ${preview.players === 1 ? 'gardener has' : 'gardeners have'} pruned today`
  } else {
    standing.textContent = 'Be the first to prune today'
  }
  draw()
}

function draw(): void {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const ratio = Math.min(window.devicePixelRatio, 2)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const ctx = canvas.getContext('2d')
  if (!ctx || !preview || width === 0 || height === 0) return

  // Fit the outline and the whole tree, with y pointing up.
  const points = [
    ...preview.outline,
    ...preview.branches.flat(),
    ...preview.leaves,
  ]
  const xs = points.map(point => point[0])
  const ys = points.map(point => point[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const scale = Math.min(
    (width - PADDING * 2) / (maxX - minX || 1),
    (height - PADDING * 2) / (maxY - minY || 1),
  )
  const offsetX = (width - (maxX - minX) * scale) / 2
  const offsetY = (height - (maxY - minY) * scale) / 2
  const sx = (x: number): number => offsetX + (x - minX) * scale
  const sy = (y: number): number => height - offsetY - (y - minY) * scale

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = BARK
  ctx.lineCap = 'round'
  for (const branch of preview.branches) {
    for (let i = 1; i < branch.length; i++) {
      const [x0, y0, r0] = branch[i - 1] as [number, number, number]
      const [x1, y1] = branch[i] as [number, number, number]
      ctx.lineWidth = Math.max(1, r0 * 2 * scale)
      ctx.beginPath()
      ctx.moveTo(sx(x0), sy(y0))
      ctx.lineTo(sx(x1), sy(y1))
      ctx.stroke()
    }
  }

  ctx.fillStyle = LEAF
  const leafRadius = Math.max(1.5, preview.leafRadius * scale)
  for (const [x, y] of preview.leaves) {
    ctx.beginPath()
    ctx.arc(sx(x), sy(y), leafRadius, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.strokeStyle = INK
  ctx.lineWidth = 2
  ctx.setLineDash([6, 5])
  ctx.beginPath()
  preview.outline.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(sx(x), sy(y))
    else ctx.lineTo(sx(x), sy(y))
  })
  ctx.closePath()
  ctx.stroke()
  ctx.setLineDash([])
}

window.addEventListener('resize', draw)
void load()
