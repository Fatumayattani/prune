// The set around the tree: a glazed bonsai pot with mossy soil, a wooden
// table, and a paper screen behind it. The target outline is painted on the
// screen, and a light in front of the tree casts its shadow onto the paper.

import * as THREE from 'three'
import type {Shape} from '../../shared/puzzle/shape.ts'
import {outlineMesh} from '../tree/outline.ts'
import {mossTexture, paperTexture, woodTexture} from './textures.ts'

export type Stage = {
  readonly group: THREE.Group
  readonly outline: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  /** Everything worth keeping in view: tree, pot and outline. */
  readonly focus: THREE.Box3
  /** Height of the table top, where cut branches land. */
  readonly floorY: number
  dispose(): void
}

export function createStage(tree: THREE.Object3D, shape: Shape): Stage {
  const group = new THREE.Group()
  const treeBox = new THREE.Box3().setFromObject(tree)
  const treeSize = treeBox.getSize(new THREE.Vector3())

  // Pot: a shallow round bonsai pot whose soil line sits at y = 0.
  const potRadius = THREE.MathUtils.clamp(treeSize.x * 0.3, 5, 12)
  const potHeight = potRadius * 0.32
  const profile = [
    new THREE.Vector2(0, -potHeight),
    new THREE.Vector2(potRadius * 0.82, -potHeight),
    new THREE.Vector2(potRadius * 0.9, -potHeight * 0.92),
    new THREE.Vector2(potRadius * 0.97, -potHeight * 0.4),
    new THREE.Vector2(potRadius, potHeight * 0.12),
    new THREE.Vector2(potRadius * 1.04, potHeight * 0.18),
    new THREE.Vector2(potRadius * 1.04, potHeight * 0.26),
    new THREE.Vector2(potRadius * 0.95, potHeight * 0.26),
    new THREE.Vector2(potRadius * 0.93, 0.05),
  ]
  const pot = new THREE.Mesh(
    new THREE.LatheGeometry(profile, 72),
    new THREE.MeshPhysicalMaterial({
      color: 0x2e4a57,
      roughness: 0.32,
      clearcoat: 0.8,
      clearcoatRoughness: 0.25,
    }),
  )
  pot.castShadow = true
  pot.receiveShadow = true

  const moss = mossTexture()
  moss.repeat.set(2, 2)
  const soil = new THREE.Mesh(
    new THREE.CircleGeometry(potRadius * 0.94, 64),
    new THREE.MeshStandardMaterial({map: moss, roughness: 1}),
  )
  soil.rotation.x = -Math.PI / 2
  soil.position.y = 0.06
  soil.receiveShadow = true

  // A few pebbles on the moss.
  const pebbleMaterial = new THREE.MeshStandardMaterial({
    color: 0x8d877c,
    roughness: 0.9,
  })
  const pebbles: THREE.Mesh[] = []
  for (const [angle, distance, size] of [
    [0.6, 0.62, 0.32],
    [2.4, 0.7, 0.24],
    [4.1, 0.55, 0.28],
    [5.3, 0.74, 0.2],
  ] as const) {
    const pebble = new THREE.Mesh(
      new THREE.IcosahedronGeometry(potRadius * size * 0.18, 1),
      pebbleMaterial,
    )
    pebble.scale.y = 0.55
    pebble.position.set(
      Math.cos(angle) * potRadius * distance,
      0.12,
      Math.sin(angle) * potRadius * distance,
    )
    pebble.castShadow = true
    pebbles.push(pebble)
  }

  // Table the pot stands on.
  const tableTop = -potHeight
  const tableWidth = Math.max(treeSize.x, treeSize.y) * 8
  const tableDepth = potRadius * 4
  const wood = woodTexture()
  wood.repeat.set(3, 1)
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(tableWidth, potRadius * 0.5, tableDepth),
    new THREE.MeshStandardMaterial({map: wood, roughness: 0.6}),
  )
  table.position.set(
    treeBox.getCenter(new THREE.Vector3()).x,
    tableTop - potRadius * 0.25,
    0,
  )
  table.receiveShadow = true

  // Paper screen behind the tree, standing on the table, with the outline
  // painted just in front of the paper.
  const screenZ = Math.min(treeBox.min.z, -potRadius) - 1.5
  const screenHeight = treeSize.y * 3 + potHeight
  const screenWidth = tableWidth
  const paper = paperTexture()
  paper.repeat.set(screenWidth / 40, screenHeight / 40)
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(screenWidth, screenHeight),
    new THREE.MeshStandardMaterial({map: paper, roughness: 1}),
  )
  screen.position.set(table.position.x, tableTop + screenHeight / 2, screenZ)
  screen.receiveShadow = true

  const outline = outlineMesh(shape, screenZ + 0.05, 0.4)

  group.add(pot, soil, ...pebbles, table, screen, outline)

  const focus = treeBox.clone().union(new THREE.Box3().setFromObject(pot))
  focus.expandByObject(outline)

  return {
    group,
    outline,
    focus,
    floorY: tableTop,
    dispose() {
      group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return
        object.geometry.dispose()
        const material = object.material
        if (material instanceof THREE.Material) material.dispose()
      })
      for (const texture of [moss, wood, paper]) texture.dispose()
    },
  }
}
