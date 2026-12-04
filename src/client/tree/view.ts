// Renders a TreeModel. Cut branches are hidden and their stumps show a cut
// face, and a selected branch (with everything growing from it) is drawn
// highlighted so the player can see what a cut would remove. Geometry code
// ported from EZ-Tree (MIT, Daniel Greenheck).

import * as THREE from 'three'
import {leafCenter} from '../../shared/puzzle/score.ts'
import {
  type LeafNode,
  leafQuads,
  type TreeModel,
} from '../../shared/tree/model.ts'
import {thickness} from '../../shared/tree/thickness.ts'
import type {Point, Target} from './pick.ts'
import {ringsTexture} from './rings.ts'
import {stumpPose} from './stump.ts'
import {barkTextures, leafTexture} from './textures.ts'
import {addWind} from './wind.ts'

const HIGHLIGHT = 0xff5a3c
/** Size of the ring around each stray leaf, in CSS pixels. */
const MARKER_SIZE = 22
/**
 * Glow for leaves that stick out of the target shape. Blue, because no
 * species has blue leaves: amber vanished into the aspen's gold.
 */
const OUTSIDE = 0x3fa9ff

type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhongMaterial>

export class TreeView extends THREE.Group {
  readonly model: TreeModel
  readonly #branches: Mesh
  readonly #leaves: Mesh
  readonly #selectedBranches: Mesh
  readonly #selectedLeaves: Mesh
  readonly #outsideLeaves: Mesh
  /** Rings around leaves that stick out, so even one small leaf is found. */
  readonly #hintMarkers: THREE.Points<
    THREE.BufferGeometry,
    THREE.PointsMaterial
  >
  readonly #stumps = new THREE.Group()
  readonly #stumpMaterial: THREE.MeshPhongMaterial
  readonly #time = {value: 0}

  constructor(model: TreeModel) {
    super()
    this.model = model
    const {bark, leaves} = model.options

    const barkMaterial = new THREE.MeshPhongMaterial({
      name: 'branches',
      flatShading: bark.flatShading,
      color: new THREE.Color(bark.tint),
    })
    if (bark.textured) {
      const textures = barkTextures(bark.type, bark.textureScale)
      barkMaterial.aoMap = textures.ao
      barkMaterial.map = textures.color
      barkMaterial.normalMap = textures.normal
    }

    const leafMaterial = new THREE.MeshPhongMaterial({
      name: 'leaves',
      map: leafTexture(leaves.type),
      color: new THREE.Color(leaves.tint),
      side: THREE.DoubleSide,
      alphaTest: leaves.alphaTest,
      dithering: true,
    })
    addWind(leafMaterial, this.#time)

    const selectedBark = barkMaterial.clone()
    selectedBark.color.set(HIGHLIGHT)
    selectedBark.emissive.set(HIGHLIGHT).multiplyScalar(0.35)
    const selectedLeaf = leafMaterial.clone()
    selectedLeaf.color.set(HIGHLIGHT)
    selectedLeaf.emissive.set(HIGHLIGHT).multiplyScalar(0.35)
    addWind(selectedLeaf, this.#time)
    const outsideLeaf = leafMaterial.clone()
    outsideLeaf.color.set(OUTSIDE)
    outsideLeaf.emissive.set(OUTSIDE).multiplyScalar(0.7)
    // Drawn over everything, so a stray leaf behind the canopy still shows.
    outsideLeaf.depthTest = false
    addWind(outsideLeaf, this.#time)

    this.#branches = mesh(barkMaterial)
    this.#leaves = mesh(leafMaterial)
    this.#selectedBranches = mesh(selectedBark)
    this.#selectedLeaves = mesh(selectedLeaf)
    this.#outsideLeaves = mesh(outsideLeaf)
    this.#outsideLeaves.renderOrder = 10
    this.#hintMarkers = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({
        color: OUTSIDE,
        size: MARKER_SIZE * Math.min(window.devicePixelRatio, 2),
        sizeAttenuation: false,
        map: ringTexture(),
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    )
    this.#hintMarkers.renderOrder = 11
    this.#stumpMaterial = new THREE.MeshPhongMaterial({
      name: 'stumps',
      map: ringsTexture(),
      shininess: 4,
    })
    this.add(
      this.#branches,
      this.#leaves,
      this.#selectedBranches,
      this.#selectedLeaves,
      this.#outsideLeaves,
      this.#hintMarkers,
      this.#stumps,
    )
    this.show(new Set(), new Set(), [], new Set())
  }

  /**
   * Rebuilds the geometry: removed branches hidden, selected branches
   * highlighted, leaves outside the shape tinted (by leaf index), and a cut
   * face on every cut whose stump is still on the tree.
   */
  show(
    removed: ReadonlySet<number>,
    selected: ReadonlySet<number>,
    cuts: readonly number[],
    outside: ReadonlySet<number>,
  ): void {
    const normal = (id: number) => !removed.has(id) && !selected.has(id)
    const highlighted = (id: number) => !removed.has(id) && selected.has(id)
    replace(this.#branches, branchGeometry(this.model, normal))
    replace(
      this.#leaves,
      leafGeometry(
        this.model,
        (leaf, i) => normal(leaf.branch) && !outside.has(i),
      ),
    )
    replace(this.#selectedBranches, branchGeometry(this.model, highlighted))
    replace(
      this.#selectedLeaves,
      leafGeometry(this.model, leaf => highlighted(leaf.branch)),
    )
    replace(
      this.#outsideLeaves,
      leafGeometry(
        this.model,
        (leaf, i) => normal(leaf.branch) && outside.has(i),
      ),
    )
    const marked = this.model.leaves.flatMap((leaf, i) =>
      normal(leaf.branch) && outside.has(i) ? leafCenter(leaf).toArray() : [],
    )
    this.#hintMarkers.geometry.dispose()
    this.#hintMarkers.geometry = new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(marked, 3),
    )
    this.#showStumps(removed, cuts)
  }

  /**
   * A separate copy of some branches and their leaves, sharing this tree's
   * materials, for animating a cut piece as it falls.
   */
  detach(branchIds: ReadonlySet<number>): THREE.Group {
    const include = (id: number) => branchIds.has(id)
    const piece = new THREE.Group()
    piece.add(
      mesh(this.#branches.material, branchGeometry(this.model, include)),
      mesh(
        this.#leaves.material,
        leafGeometry(this.model, leaf => include(leaf.branch)),
      ),
    )
    return piece
  }

  /** World positions of the leaf centres on some branches. */
  leafCenters(branchIds: ReadonlySet<number>): THREE.Vector3[] {
    this.updateMatrixWorld()
    return this.model.leaves
      .filter(leaf => branchIds.has(leaf.branch))
      .map(leaf => leafCenter(leaf).applyMatrix4(this.matrixWorld))
  }

  get leafMaterial(): THREE.MeshPhongMaterial {
    return this.#leaves.material
  }

  #showStumps(removed: ReadonlySet<number>, cuts: readonly number[]): void {
    for (const child of this.#stumps.children) {
      if (child instanceof THREE.Mesh) child.geometry.dispose()
    }
    this.#stumps.clear()
    for (const cut of cuts) {
      const parent = this.model.branches[cut]?.parent
      if (parent === undefined || removed.has(parent)) continue
      const found = stumpPose(this.model, cut)
      if (!found) continue
      const level = this.model.branches[cut]?.level ?? 0
      const pose = {...found, radius: found.radius * thickness(level)}
      // A short stub of branch left above the bark, capped with the cut face,
      // so the cut reads clearly even when seen from the side.
      const stubLength = pose.radius * 1.2
      const turn = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        pose.normal,
      )
      const stub = new THREE.Mesh(
        new THREE.CylinderGeometry(
          pose.radius,
          pose.radius,
          stubLength,
          12,
          1,
          true,
        ),
        this.#branches.material,
      )
      stub.quaternion.copy(turn)
      stub.position
        .copy(pose.position)
        .addScaledVector(pose.normal, stubLength / 2)
      stub.castShadow = true

      const face = new THREE.Mesh(
        new THREE.CircleGeometry(pose.radius, 20),
        this.#stumpMaterial,
      )
      // CircleGeometry faces +Z; turn it to face along the branch.
      face.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        pose.normal,
      )
      face.position.copy(pose.position).addScaledVector(pose.normal, stubLength)
      this.#stumps.add(stub, face)
    }
  }

  /**
   * Screen-space tap targets for every branch still on the tree: a line
   * along each branch plus a point at each leaf, in CSS pixels.
   */
  targets(
    camera: THREE.Camera,
    width: number,
    height: number,
    removed: ReadonlySet<number>,
  ): Target[] {
    this.updateMatrixWorld()
    const toScreen = (v: THREE.Vector3): Point => {
      const p = v.clone().applyMatrix4(this.matrixWorld).project(camera)
      return [((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height]
    }

    const targets: Target[] = []
    for (const branch of this.model.branches) {
      if (removed.has(branch.id)) continue
      targets.push({
        branch: branch.id,
        points: branch.sections.map(section => toScreen(section.origin)),
      })
    }
    for (const leaf of this.model.leaves) {
      if (removed.has(leaf.branch)) continue
      targets.push({branch: leaf.branch, points: [toScreen(leafCenter(leaf))]})
    }
    return targets
  }

  update(elapsedSeconds: number): void {
    this.#time.value = elapsedSeconds
  }

  dispose(): void {
    for (const m of [
      this.#branches,
      this.#leaves,
      this.#selectedBranches,
      this.#selectedLeaves,
      this.#outsideLeaves,
    ]) {
      m.geometry.dispose()
      m.material.dispose()
    }
    for (const child of this.#stumps.children) {
      if (child instanceof THREE.Mesh) child.geometry.dispose()
    }
    this.#hintMarkers.geometry.dispose()
    this.#hintMarkers.material.map?.dispose()
    this.#hintMarkers.material.dispose()
    this.#stumpMaterial.dispose()
  }
}

/** A soft ring, drawn around each leaf the hint points at. */
function ringTexture(): THREE.CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2)
    ctx.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function mesh(
  material: THREE.MeshPhongMaterial,
  geometry: THREE.BufferGeometry = new THREE.BufferGeometry(),
): Mesh {
  const m = new THREE.Mesh(geometry, material)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

function replace(m: Mesh, geometry: THREE.BufferGeometry): void {
  m.geometry.dispose()
  m.geometry = geometry
}

function branchGeometry(
  model: TreeModel,
  include: (branchId: number) => boolean,
): THREE.BufferGeometry {
  const verts: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (const branch of model.branches) {
    if (!include(branch.id)) continue
    const offset = verts.length / 3
    const n = branch.segmentCount
    const boost = thickness(branch.level)

    branch.sections.forEach((section, i) => {
      const v = i % 2 === 0 ? 0 : 1
      for (let j = 0; j <= n; j++) {
        const angle = (2 * Math.PI * (j % n)) / n
        const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
        const normal = radial
          .clone()
          .applyEuler(section.orientation)
          .normalize()
        const vertex = radial
          .multiplyScalar(section.radius * boost)
          .applyEuler(section.orientation)
          .add(section.origin)
        verts.push(vertex.x, vertex.y, vertex.z)
        normals.push(normal.x, normal.y, normal.z)
        uvs.push(j === n ? 1 : j / n, v)
      }
    })

    const stride = n + 1
    for (let i = 0; i < branch.sections.length - 1; i++) {
      for (let j = 0; j < n; j++) {
        const v1 = offset + i * stride + j
        const v2 = v1 + 1
        const v3 = v1 + stride
        const v4 = v2 + stride
        indices.push(v1, v3, v2, v2, v3, v4)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

function leafGeometry(
  model: TreeModel,
  include: (leaf: LeafNode, index: number) => boolean,
): THREE.BufferGeometry {
  const verts: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const quads = leafQuads(model.options)

  model.leaves.forEach((leaf, index) => {
    if (!include(leaf, index)) return
    const w = leaf.size
    const l = leaf.size
    for (let q = 0; q < quads; q++) {
      const turn = new THREE.Euler(0, (q * Math.PI) / 2, 0)
      const i = verts.length / 3
      for (const corner of [
        new THREE.Vector3(-w / 2, l, 0),
        new THREE.Vector3(-w / 2, 0, 0),
        new THREE.Vector3(w / 2, 0, 0),
        new THREE.Vector3(w / 2, l, 0),
      ]) {
        corner.applyEuler(turn).applyEuler(leaf.orientation).add(leaf.origin)
        verts.push(corner.x, corner.y, corner.z)
      }
      uvs.push(0, 1, 0, 0, 1, 0, 1, 1)
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
