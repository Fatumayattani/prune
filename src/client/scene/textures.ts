// Procedural textures for the set: paper for the screen, wood for the table
// and moss for the soil. Drawn on canvases, so there are no images to load.

import * as THREE from 'three'
import {Rng} from '../../shared/tree/rng.ts'

function canvasTexture(
  size: number,
  draw: (g: CanvasRenderingContext2D, rng: Rng) => void,
  seed: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const g = canvas.getContext('2d')
  if (!g) throw Error('2D canvas unavailable')
  draw(g, new Rng(seed))
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

/** Warm rice paper with faint fibres. */
export function paperTexture(): THREE.CanvasTexture {
  return canvasTexture(
    512,
    (g, rng) => {
      g.fillStyle = '#efe7d6'
      g.fillRect(0, 0, 512, 512)
      for (let i = 0; i < 2600; i++) {
        const x = rng.random(512)
        const y = rng.random(512)
        const length = rng.random(14, 3)
        const angle = rng.random(Math.PI * 2)
        g.strokeStyle = `rgb(120 100 70 / ${rng.random(0.08, 0.02)})`
        g.lineWidth = rng.random(1.2, 0.4)
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length)
        g.stroke()
      }
    },
    11,
  )
}

/** Warm wood grain running along the table. */
export function woodTexture(): THREE.CanvasTexture {
  return canvasTexture(
    512,
    (g, rng) => {
      g.fillStyle = '#7a5434'
      g.fillRect(0, 0, 512, 512)
      for (let y = 0; y < 512; y += 2) {
        const shade = 0.5 + 0.5 * Math.sin(y * 0.09 + Math.sin(y * 0.013) * 4)
        g.fillStyle = `rgb(${90 + shade * 40} ${60 + shade * 26} ${36 + shade * 14} / 0.55)`
        g.fillRect(0, y, 512, 2)
      }
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgb(50 30 15 / ${rng.random(0.12, 0.03)})`
        g.fillRect(rng.random(512), rng.random(512), rng.random(40, 6), 1)
      }
    },
    23,
  )
}

/** Mossy soil: dark earth speckled with greens. */
export function mossTexture(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    (g, rng) => {
      g.fillStyle = '#3b2f22'
      g.fillRect(0, 0, 256, 256)
      for (let i = 0; i < 4200; i++) {
        const green = rng.random(1) > 0.35
        g.fillStyle = green
          ? `rgb(${rng.random(90, 50)} ${rng.random(140, 95)} ${rng.random(60, 30)} / 0.8)`
          : `rgb(${rng.random(90, 60)} ${rng.random(70, 50)} ${rng.random(50, 35)} / 0.8)`
        const r = rng.random(3.2, 0.8)
        g.beginPath()
        g.arc(rng.random(256), rng.random(256), r, 0, Math.PI * 2)
        g.fill()
      }
    },
    37,
  )
}
