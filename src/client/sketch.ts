// Draws a flat tree sketch (see src/shared/puzzle/sketch.ts) onto a canvas:
// paper, bark lines, leaf dots and the dashed target outline.

import type {Drawing} from '../shared/api.ts'

const PAPER = '#efe8da'
const INK = '#2b2620'
const BARK = '#5b4030'
const LEAF = 'rgb(95 138 58 / 0.85)'

export type SketchStyle = {
  /** Space around the drawing, in CSS pixels. */
  padding: number
  outlineWidth: number
  dash: number[]
  /** How strongly the tree is drawn, 0 to 1. Lower lets the outline lead. */
  treeAlpha?: number
  /** Fills the outline, so different outlines are easy to tell apart. */
  outlineFill?: string
}

/** Fits the outline and tree into the canvas at its current CSS size. */
export function drawSketch(
  canvas: HTMLCanvasElement,
  drawing: Drawing,
  style: SketchStyle,
): void {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const ratio = Math.min(window.devicePixelRatio, 2)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const ctx = canvas.getContext('2d')
  if (!ctx || width === 0 || height === 0) return

  // Fit everything, with y pointing up.
  const points = [
    ...drawing.outline,
    ...drawing.branches.flat(),
    ...drawing.leaves,
  ]
  const xs = points.map(point => point[0])
  const ys = points.map(point => point[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const scale = Math.min(
    (width - style.padding * 2) / (maxX - minX || 1),
    (height - style.padding * 2) / (maxY - minY || 1),
  )
  const offsetX = (width - (maxX - minX) * scale) / 2
  const offsetY = (height - (maxY - minY) * scale) / 2
  const sx = (x: number): number => offsetX + (x - minX) * scale
  const sy = (y: number): number => height - offsetY - (y - minY) * scale

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, width, height)

  ctx.globalAlpha = style.treeAlpha ?? 1
  ctx.strokeStyle = BARK
  ctx.lineCap = 'round'
  for (const branch of drawing.branches) {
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
  const leafRadius = Math.max(1, drawing.leafRadius * scale)
  for (const [x, y] of drawing.leaves) {
    ctx.beginPath()
    ctx.arc(sx(x), sy(y), leafRadius, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.globalAlpha = 1
  ctx.strokeStyle = INK
  ctx.lineWidth = style.outlineWidth
  ctx.setLineDash(style.dash)
  ctx.beginPath()
  drawing.outline.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(sx(x), sy(y))
    else ctx.lineTo(sx(x), sy(y))
  })
  ctx.closePath()
  if (style.outlineFill) {
    ctx.fillStyle = style.outlineFill
    ctx.fill()
  }
  ctx.stroke()
  ctx.setLineDash([])
}
