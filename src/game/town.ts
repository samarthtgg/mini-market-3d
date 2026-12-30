import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildTownHuman } from './human'

function col(hex: string): THREE.Color {
  return new THREE.Color(hex)
}

export const TOWN_SIZE = 10000
export const TOWN_CHUNK = 200
export const TOWN_RENDER_RADIUS = 2
export const TOWN_ROAD_STEP = 100
export const TOWN_SKIP_RADIUS = 100
/** New chunks loaded per frame. Spreads the build cost so walking into new blocks does not freeze the frame. */
const CHUNK_LOAD_BUDGET = 1

const townCarPaint = new Map<string, THREE.MeshStandardMaterial>()
function carPaintMat(hex: string): THREE.MeshStandardMaterial {
  let m = townCarPaint.get(hex)
  if (!m) { m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.4, metalness: 0.3 }); townCarPaint.set(hex, m) }
  return m
}
const townCarRoofMat = new THREE.MeshStandardMaterial({ color: '#2a3036', roughness: 0.4 })

type Obstacle = { x: number; z: number; w: number; d: number }

type ChunkAnim = { mesh: THREE.Object3D; axis: 'x' | 'z'; speed: number; min: number; max: number; phase: number; baseY: number; z: number; x: number; legL?: THREE.Group; legR?: THREE.Group; armL?: THREE.Group; armR?: THREE.Group }

type Chunk = {
  key: string
  cx: number
  cz: number
  group: THREE.Group
  obstacles: Obstacle[]
  anims: ChunkAnim[]
}

function makeRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(cx: number, cz: number): number {
  return ((cx * 73856093) ^ (cz * 19349663)) >>> 0
}

function tinted(geo: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const count = geo.attributes.position.count
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    data[i * 3] = color.r
    data[i * 3 + 1] = color.g
    data[i * 3 + 2] = color.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(data, 3))
  return geo
}

function boxPart(w: number, h: number, d: number, color: THREE.Color, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d)
  if (rx) geo.rotateX(rx)
  if (ry) geo.rotateY(ry)
  if (rz) geo.rotateZ(rz)
  geo.translate(x, y, z)
  return tinted(geo, color)
}

function cylPart(rt: number, rb: number, h: number, seg: number, color: THREE.Color, x: number, y: number, z: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg)
  geo.translate(x, y, z)
  return tinted(geo, color)
}

function spherePart(r: number, sx: number, sy: number, sz: number, color: THREE.Color, x: number, y: number, z: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(r, 8, 6)
  geo.scale(sx, sy, sz)
  geo.translate(x, y, z)
  return tinted(geo, color)
}

function coneRoofPart(sx: number, sy: number, sz: number, color: THREE.Color, x: number, y: number, z: number, ry = 0): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(1, 1, 4)
  geo.rotateY(Math.PI / 4)
  geo.scale(sx, sy, sz)
  if (ry) geo.rotateY(ry)
  geo.translate(x, y, z)
  return tinted(geo, color)
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (!parts.length) return new THREE.BufferGeometry()
  const merged = mergeGeometries(parts, false)
  for (const part of parts) part.dispose()
  return merged ?? new THREE.BufferGeometry()
}

function proceduralTexture(key: string, w: number, h: number, shade: (x: number, y: number) => [number, number, number], repeatX = 1, repeatY = 1): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const [r, g, b] = shade(x, y)
    const i = (y * w + x) * 4
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.repeat.set(repeatX, repeatY)
  tex.needsUpdate = true
  tex.name = key
  return tex
}

export class Town {
  private readonly scene: THREE.Scene
  private readonly chunks = new Map<string, Chunk>()
  private readonly anims: ChunkAnim[] = []
  private time = 0

  private readonly groundMat: THREE.MeshStandardMaterial
  private readonly roadMat: THREE.MeshStandardMaterial
  private readonly sidewalkMat: THREE.MeshStandardMaterial
  private readonly wallMat: THREE.MeshStandardMaterial
  private readonly roofMat: THREE.MeshStandardMaterial
  private readonly windowMat: THREE.MeshStandardMaterial
  private readonly doorMat: THREE.MeshStandardMaterial
  private readonly trunkMat: THREE.MeshStandardMaterial
  private readonly leafMat: THREE.MeshStandardMaterial
  private readonly lampPostMat: THREE.MeshStandardMaterial
  private readonly lampGlassMat: THREE.MeshStandardMaterial
  private readonly accentMat: THREE.MeshStandardMaterial

  obstacles: Obstacle[] = []

  constructor(scene: THREE.Scene) {
    this.scene = scene
    const grass = proceduralTexture('town-grass', 64, 64, (x, y) => {
      const n1 = ((x * 31 + y * 17 + x * y * 7) % 23) / 23
      const n2 = ((x * 11 + y * 29) % 13) / 13
      const v = 108 + n1 * 24 + n2 * 12
      return [Math.round(v * 0.7), Math.round(v), Math.round(v * 0.6)]
    }, 250, 250)
    this.groundMat = new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95, metalness: 0 })
    this.roadMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.05 })
    this.sidewalkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 })
    this.wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 })
    this.roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 })
    this.windowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.3, emissive: col('#ffcf7a'), emissiveIntensity: 0.15 })
    this.doorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 })
    this.trunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 })
    this.leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 })
    this.lampPostMat = new THREE.MeshStandardMaterial({ color: '#2a3a36', roughness: 0.4, metalness: 0.7 })
    this.lampGlassMat = new THREE.MeshStandardMaterial({ color: '#ffdc8a', emissive: col('#ffc45e'), emissiveIntensity: 1.4, roughness: 0.24 })
    this.accentMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 })

    // Base ground plane covering the whole town so there are no holes between streamed chunks.
    const baseGround = new THREE.Mesh(new THREE.PlaneGeometry(TOWN_SIZE, TOWN_SIZE), this.groundMat)
    baseGround.rotation.x = -Math.PI / 2
    baseGround.position.set(0, -0.08, 0)
    baseGround.receiveShadow = true
    this.scene.add(baseGround)

    this.buildConnector()
  }

  /** Bridge between the existing city road (ends at x=88) and the town road grid (starts at x=200). */
  private buildConnector(): void {
    const roadParts: THREE.BufferGeometry[] = []
    const sidewalkParts: THREE.BufferGeometry[] = []
    const markingParts: THREE.BufferGeometry[] = []
    const lampPostParts: THREE.BufferGeometry[] = []
    const lampGlassParts: THREE.BufferGeometry[] = []
    const trunkParts: THREE.BufferGeometry[] = []
    const leafParts: THREE.BufferGeometry[] = []

    const roadHalf = 6
    const sideWalkW = 2.4
    const minZ = 26.5
    const maxZ = 38.5
    const cz = (minZ + maxZ) / 2

    for (const [x0, x1] of [[88, 200], [-200, -88]] as [number, number][]) {
      const cx = (x0 + x1) / 2
      const w = x1 - x0
      const c = col('#3a3f44')
      roadParts.push(boxPart(w, 0.06, roadHalf * 2, c, cx, 0.01, cz))
      const sc = col('#9a9a92')
      sidewalkParts.push(boxPart(w, 0.1, sideWalkW, sc, cx, 0.03, cz - roadHalf - sideWalkW / 2 - 0.1))
      sidewalkParts.push(boxPart(w, 0.1, sideWalkW, sc, cx, 0.03, cz + roadHalf + sideWalkW / 2 + 0.1))
      for (let x = x0 + 3; x < x1; x += 6) {
        markingParts.push(boxPart(2.4, 0.02, 0.18, col('#e9e6dc'), x + 1.2, 0.025, cz))
      }
    }

    // Lamps along connector.
    for (const x of [100, 120, 140, 160, 180, -100, -120, -140, -160, -180]) {
      lampPostParts.push(cylPart(0.09, 0.12, 3.6, 8, col('#2a3a36'), x, 1.8, cz + 0.6))
      lampPostParts.push(boxPart(0.9, 0.08, 0.08, col('#2a3a36'), x, 3.62, cz + 1.0))
      lampGlassParts.push(boxPart(0.34, 0.28, 0.34, col('#ffdc8a'), x, 3.78, cz + 1.0))
    }

    // Street trees along connector.
    const rng = makeRng(7777)
    for (const x of [100, 120, 140, 160, 180, -100, -120, -140, -160, -180]) {
      if (rng() < 0.75) this.addTree(trunkParts, leafParts, x, cz + roadHalf + 3.2, rng)
      if (rng() < 0.75) this.addTree(trunkParts, leafParts, x, cz - roadHalf - 3.2, rng)
    }

    const addMesh = (parts: THREE.BufferGeometry[], mat: THREE.Material, receiveShadow = true, castShadow = false) => {
      if (!parts.length) return
      const geo = mergeParts(parts)
      if (geo.attributes.position.count === 0) { geo.dispose(); return }
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = castShadow
      mesh.receiveShadow = receiveShadow
      this.scene.add(mesh)
    }
    addMesh(roadParts, this.roadMat)
    addMesh(sidewalkParts, this.sidewalkMat)
    addMesh(markingParts, this.accentMat, false, false)
    addMesh(trunkParts, this.trunkMat)
    addMesh(leafParts, this.leafMat)
    addMesh(lampPostParts, this.lampPostMat)
    addMesh(lampGlassParts, this.lampGlassMat, false, false)
  }

  update(dt: number, focusX: number, focusZ: number): void {
    this.time += dt
    const cx = Math.floor(focusX / TOWN_CHUNK)
    const cz = Math.floor(focusZ / TOWN_CHUNK)

    const desired = new Set<string>()
    for (let dx = -TOWN_RENDER_RADIUS; dx <= TOWN_RENDER_RADIUS; dx += 1) {
      for (let dz = -TOWN_RENDER_RADIUS; dz <= TOWN_RENDER_RADIUS; dz += 1) {
        if (dx * dx + dz * dz > TOWN_RENDER_RADIUS * TOWN_RENDER_RADIUS + 1) continue
        const kx = cx + dx
        const kz = cz + dz
        const centerDist = Math.hypot(kx * TOWN_CHUNK + TOWN_CHUNK / 2, kz * TOWN_CHUNK + TOWN_CHUNK / 2)
        if (centerDist < TOWN_SKIP_RADIUS) continue
        if (Math.abs(kx * TOWN_CHUNK) > TOWN_SIZE / 2 || Math.abs(kz * TOWN_CHUNK) > TOWN_SIZE / 2) continue
        desired.add(`${kx},${kz}`)
      }
    }

    for (const key of [...this.chunks.keys()]) {
      if (!desired.has(key)) this.unloadChunk(key)
    }
    // Load missing chunks nearest first, a few per frame at most.
    const missing: { x: number; z: number; d: number }[] = []
    for (const key of desired) {
      if (this.chunks.has(key)) continue
      const [x, z] = key.split(',').map(Number)
      const dx = (x + 0.5) * TOWN_CHUNK - focusX
      const dz = (z + 0.5) * TOWN_CHUNK - focusZ
      missing.push({ x, z, d: dx * dx + dz * dz })
    }
    missing.sort((a, b) => a.d - b.d)
    for (let i = 0; i < missing.length && i < CHUNK_LOAD_BUDGET; i += 1) this.loadChunk(missing[i].x, missing[i].z)

    for (const anim of this.anims) {
      const t = this.time * (0.6 + Math.abs(anim.speed) * 0.1) + anim.phase
      const pos = anim.min + (Math.sin(t) * 0.5 + 0.5) * (anim.max - anim.min)
      if (anim.axis === 'x') {
        anim.mesh.position.x = pos
        anim.mesh.position.z = anim.z
        anim.mesh.rotation.y = anim.speed >= 0 ? Math.PI / 2 : -Math.PI / 2
      } else {
        anim.mesh.position.z = pos
        anim.mesh.position.x = anim.x
        anim.mesh.rotation.y = anim.speed >= 0 ? 0 : Math.PI
      }
      anim.mesh.position.y = anim.baseY + Math.abs(Math.sin(t * 2)) * 0.04
      const swing = Math.sin(t * 2) * 0.45
      if (anim.legL) anim.legL.rotation.x = swing
      if (anim.legR) anim.legR.rotation.x = -swing
      if (anim.armL) anim.armL.rotation.x = -swing * 0.5
      if (anim.armR) anim.armR.rotation.x = swing * 0.5
    }
  }

  obstaclesNear(x: number, z: number, margin = 4): Obstacle[] {
    const cx = Math.floor(x / TOWN_CHUNK), cz = Math.floor(z / TOWN_CHUNK)
    const out: Obstacle[] = []
    const reach = margin >= TOWN_CHUNK ? 2 : 1
    for (let dx = -reach; dx <= reach; dx += 1) for (let dz = -reach; dz <= reach; dz += 1) {
      const chunk = this.chunks.get(`${cx + dx},${cz + dz}`)
      if (!chunk) continue
      for (const o of chunk.obstacles) if (Math.abs(x - o.x) < o.w / 2 + margin && Math.abs(z - o.z) < o.d / 2 + margin) out.push(o)
    }
    return out
  }

  static outOfTown(x: number, z: number): boolean {
    return Math.abs(x) > TOWN_SIZE / 2 || Math.abs(z) > TOWN_SIZE / 2
  }

  setNight(night: number): void {
    this.windowMat.emissiveIntensity = 0.15 + 1.9 * night
    this.lampGlassMat.emissiveIntensity = 0.6 + 2.6 * night
  }

  private unloadChunk(key: string): void {
    const chunk = this.chunks.get(key)
    if (!chunk) return
    this.scene.remove(chunk.group)
    chunk.group.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && m.geometry) m.geometry.dispose()
    })
    for (const anim of chunk.anims) {
      const idx = this.anims.indexOf(anim)
      if (idx !== -1) this.anims.splice(idx, 1)
    }
    if (chunk.obstacles.length) {
      const gone = new Set(chunk.obstacles)
      this.obstacles = this.obstacles.filter(o => !gone.has(o))
    }
    this.chunks.delete(key)
  }

  private loadChunk(cx: number, cz: number): void {
    const key = `${cx},${cz}`
    const CS = TOWN_CHUNK
    const minX = cx * CS
    const maxX = (cx + 1) * CS
    const minZ = cz * CS
    const maxZ = (cz + 1) * CS
    const centerX = (minX + maxX) / 2
    const centerZ = (minZ + maxZ) / 2
    const rng = makeRng(hash2(cx, cz))

    const group = new THREE.Group()
    group.name = `town-chunk-${key}`

    const obstacles: Obstacle[] = []
    const anims: ChunkAnim[] = []

    // The base ground plane already covers the whole town, so no per-chunk ground mesh is needed.

    // Road grid aligned to 100m, offset so one horizontal road is z=32.5 (matches existing city road).
    const roadXs: number[] = []
    const roadZs: number[] = []
    for (let x = Math.ceil(minX / TOWN_ROAD_STEP) * TOWN_ROAD_STEP; x <= maxX; x += TOWN_ROAD_STEP) roadXs.push(x)
    for (let k = Math.ceil((minZ - 32.5) / TOWN_ROAD_STEP); k <= Math.floor((maxZ - 32.5) / TOWN_ROAD_STEP); k += 1) roadZs.push(32.5 + k * TOWN_ROAD_STEP)
    if (!roadXs.length) roadXs.push(centerX)
    if (!roadZs.length) roadZs.push(centerZ)
    const chunkOverlapsCityX = minX < 100 && maxX > -100
    const chunkOverlapsCityZ = minZ < 80 && maxZ > -20
    const skippedRoadX = new Set(roadXs.filter(rx => Math.abs(rx) < 50 && chunkOverlapsCityZ))
    const skippedRoadZ = new Set(roadZs.filter(rz => rz > -20 && rz < 80 && chunkOverlapsCityX))
    const drawRoadXs = roadXs.filter(rx => !skippedRoadX.has(rx))
    const drawRoadZs = roadZs.filter(rz => !skippedRoadZ.has(rz))

    const roadParts: THREE.BufferGeometry[] = []
    const sidewalkParts: THREE.BufferGeometry[] = []
    const markingParts: THREE.BufferGeometry[] = []
    const lampPostParts: THREE.BufferGeometry[] = []
    const lampGlassParts: THREE.BufferGeometry[] = []

    const roadHalf = 6
    const sideWalkW = 2.4

    for (const rx of drawRoadXs) {
      const c = col(rng() < 0.5 ? '#3a3f44' : '#3f444a')
      roadParts.push(boxPart(roadHalf * 2, 0.06, CS + 2, c, rx, 0.01, centerZ))
      const sc = col('#9a9a92')
      sidewalkParts.push(boxPart(sideWalkW, 0.1, CS + 2, sc, rx - roadHalf - sideWalkW / 2 - 0.1, 0.03, centerZ))
      sidewalkParts.push(boxPart(sideWalkW, 0.1, CS + 2, sc, rx + roadHalf + sideWalkW / 2 + 0.1, 0.03, centerZ))
      for (let z = minZ; z <= maxZ; z += 6) {
        markingParts.push(boxPart(0.18, 0.02, 2.4, col('#e9e6dc'), rx, 0.025, z + 1.2))
      }
    }
    for (const rz of drawRoadZs) {
      const c = col(rng() < 0.5 ? '#3a3f44' : '#3f444a')
      roadParts.push(boxPart(CS + 2, 0.06, roadHalf * 2, c, centerX, 0.01, rz))
      const sc = col('#9a9a92')
      sidewalkParts.push(boxPart(CS + 2, 0.1, sideWalkW, sc, centerX, 0.03, rz - roadHalf - sideWalkW / 2 - 0.1))
      sidewalkParts.push(boxPart(CS + 2, 0.1, sideWalkW, sc, centerX, 0.03, rz + roadHalf + sideWalkW / 2 + 0.1))
      for (let x = minX; x <= maxX; x += 6) {
        markingParts.push(boxPart(2.4, 0.02, 0.18, col('#e9e6dc'), x + 1.2, 0.025, rz))
      }
    }

    for (const rx of drawRoadXs) {
      for (const rz of drawRoadZs) {
        lampPostParts.push(cylPart(0.09, 0.12, 3.6, 8, col('#2a3a36'), rx + 0.6, 1.8, rz + 0.6))
        lampPostParts.push(boxPart(0.9, 0.08, 0.08, col('#2a3a36'), rx + 0.6, 3.62, rz + 1.0))
        lampGlassParts.push(boxPart(0.34, 0.28, 0.34, col('#ffdc8a'), rx + 0.6, 3.78, rz + 1.0))
      }
    }

    const wallParts: THREE.BufferGeometry[] = []
    const roofParts: THREE.BufferGeometry[] = []
    const windowParts: THREE.BufferGeometry[] = []
    const doorParts: THREE.BufferGeometry[] = []
    const awningParts: THREE.BufferGeometry[] = []
    const trunkParts: THREE.BufferGeometry[] = []
    const leafParts: THREE.BufferGeometry[] = []

    const xsSorted = [...roadXs].sort((a, b) => a - b)
    const zsSorted = [...roadZs].sort((a, b) => a - b)
    const xBounds = [minX - TOWN_ROAD_STEP, ...xsSorted, maxX + TOWN_ROAD_STEP]
    const zBounds = [minZ - TOWN_ROAD_STEP, ...zsSorted, maxZ + TOWN_ROAD_STEP]

    for (let i = 0; i < xBounds.length - 1; i += 1) {
      for (let j = 0; j < zBounds.length - 1; j += 1) {
        const bx0 = xBounds[i]
        const bx1 = xBounds[i + 1]
        const bz0 = zBounds[j]
        const bz1 = zBounds[j + 1]
        const bw = bx1 - bx0
        const bd = bz1 - bz0
        if (bw < 18 || bd < 18) continue
        const bcx = (bx0 + bx1) / 2
        const bcz = (bz0 + bz1) / 2
        if (bcx < minX - 5 || bcx > maxX + 5 || bcz < minZ - 5 || bcz > maxZ + 5) continue
        // Keep the town out of the market/city neighbourhood so buildings never overlap the store, house or city road.
        if (bx0 < 100 && bx1 > -100 && bz0 < 80 && bz1 > -20) continue

        const park = rng() < 0.18
        if (park) {
          const treeCount = 3 + Math.floor(rng() * 5)
          for (let t = 0; t < treeCount; t += 1) {
            const tx = bcx + (rng() - 0.5) * (bw - 6)
            const tz = bcz + (rng() - 0.5) * (bd - 6)
            this.addTree(trunkParts, leafParts, tx, tz, rng)
          }
          continue
        }
        if (rng() < 0.12) {
          if (rng() < 0.5) this.addTree(trunkParts, leafParts, bcx, bcz, rng)
          continue
        }

        const count = rng() < 0.4 ? 1 : rng() < 0.75 ? 2 : 3
        for (let b = 0; b < count; b += 1) {
          const typeRoll = rng()
          let type: 'house' | 'shop' | 'apartment' | 'office' | 'villa' | 'warehouse' = 'house'
          if (typeRoll < 0.34) type = 'house'
          else if (typeRoll < 0.52) type = 'shop'
          else if (typeRoll < 0.68) type = 'apartment'
          else if (typeRoll < 0.8) type = 'office'
          else if (typeRoll < 0.9) type = 'villa'
          else type = 'warehouse'

          const margin = roadHalf + sideWalkW + 2.2
          const maxW = Math.min(bw - margin * 2, type === 'warehouse' ? 26 : type === 'office' ? 22 : 16)
          const maxD = Math.min(bd - margin * 2, type === 'warehouse' ? 20 : 14)
          if (maxW < 6 || maxD < 6) continue
          const w = 5 + rng() * (maxW - 5)
          const d = 5 + rng() * (maxD - 5)
          const usableW = bw - margin * 2 - w
          const usableD = bd - margin * 2 - d
          const cx2 = bcx + (rng() - 0.5) * Math.max(0, usableW)
          const cz2 = bcz + (rng() - 0.5) * Math.max(0, usableD)
          const yaw = rng() < 0.5 ? 0 : Math.PI / 2
          const rw = yaw === 0 ? w : d
          const rd = yaw === 0 ? d : w

          let stories = 1
          if (type === 'house') stories = rng() < 0.25 ? 2 : 1
          else if (type === 'villa') stories = 2
          else if (type === 'shop') stories = 1
          else if (type === 'apartment') stories = 3 + Math.floor(rng() * 5)
          else if (type === 'office') stories = 4 + Math.floor(rng() * 7)
          else if (type === 'warehouse') stories = 1
          const floorH = type === 'warehouse' ? 5.5 : 3.2
          const h = stories * floorH

          const wallColors = ['#f1dfc0', '#ecd0ad', '#e9d6b8', '#dfe6d2', '#cfe1e6', '#f3d3b8', '#e8c7b0', '#d8e0cc', '#f4e6c8', '#e5c9a8', '#dce3e8', '#e7d4ae', '#ffffff', '#e8e4dc']
          const roofColors = ['#b25b3c', '#a8503a', '#9c4d33', '#8d4a35', '#6d5a52', '#5c6670', '#7b4a38', '#4a5560', '#3a4a55']
          const wallColor = col(wallColors[Math.floor(rng() * wallColors.length)])
          const roofColor = col(roofColors[Math.floor(rng() * roofColors.length)])
          const windowColor = col('#2b3a44')
          const doorColor = col('#5a3a2a')

          wallParts.push(boxPart(rw, h, rd, wallColor, cx2, h / 2, cz2, 0, yaw))

          if (type === 'house' || type === 'villa') {
            const roofH = 1.4 + rng() * 0.9
            const roofW = (rw / 2 + 0.4) / Math.SQRT1_2
            const roofD = (rd / 2 + 0.4) / Math.SQRT1_2
            roofParts.push(coneRoofPart(roofW, roofH, roofD, roofColor, cx2, h, cz2, yaw))
            // chimney
            wallParts.push(boxPart(0.42, 1.3, 0.42, col('#8a5a48'), cx2 + (rng() - 0.5) * rw * 0.4, h + 0.5, cz2 + (rng() - 0.5) * rd * 0.3))
          } else {
            roofParts.push(boxPart(rw + 0.3, 0.35, rd + 0.3, roofColor, cx2, h + 0.18, cz2, 0, yaw))
            // parapet for tall buildings
            if (type === 'apartment' || type === 'office') {
              const ph = 0.7
              roofParts.push(boxPart(rw + 0.3, ph, 0.2, roofColor, cx2, h + 0.18 + ph / 2, cz2 + (yaw === 0 ? rd / 2 + 0.15 : 0), 0, yaw))
              roofParts.push(boxPart(rw + 0.3, ph, 0.2, roofColor, cx2, h + 0.18 + ph / 2, cz2 - (yaw === 0 ? rd / 2 + 0.15 : 0), 0, yaw))
              roofParts.push(boxPart(0.2, ph, rd + 0.3, roofColor, cx2 + (yaw === 0 ? rw / 2 + 0.15 : 0), h + 0.18 + ph / 2, cz2, 0, yaw))
              roofParts.push(boxPart(0.2, ph, rd + 0.3, roofColor, cx2 - (yaw === 0 ? rw / 2 + 0.15 : 0), h + 0.18 + ph / 2, cz2, 0, yaw))
            }
          }

          const winW = 0.9, winH = 1.1
          for (let s = 0; s < stories; s += 1) {
            const wy = (s + 0.5) * floorH + 0.2
            if (wy + winH / 2 > h) continue
            const cols = Math.max(1, Math.floor(rw / 2.4))
            for (let c = 0; c < cols; c += 1) {
              const wx = cx2 + (c - (cols - 1) / 2) * 2.0
              const wzFront = cz2 + (yaw === 0 ? rd / 2 + 0.05 : 0)
              const wzBack = cz2 - (yaw === 0 ? rd / 2 + 0.05 : 0)
              if (Math.abs(wx - cx2) < 1.2 && s === 0) continue
              windowParts.push(boxPart(winW, winH, 0.08, windowColor, wx, wy, wzFront))
              if (rng() < 0.7) windowParts.push(boxPart(winW, winH, 0.08, windowColor, wx, wy, wzBack))
              // balconies for apartments
              if ((type === 'apartment' || type === 'office') && s > 0 && rng() < 0.6) {
                roofParts.push(boxPart(winW + 0.2, 0.1, 0.7, roofColor, wx, wy - 0.55, wzFront + (yaw === 0 ? 0.35 : 0)))
              }
            }
          }

          const doorFace = cz2 + (yaw === 0 ? rd / 2 + 0.06 : 0)
          doorParts.push(boxPart(1.1, 2.1, 0.12, doorColor, cx2, 1.05, doorFace))
          // door step
          wallParts.push(boxPart(1.3, 0.12, 0.6, col('#9a9a92'), cx2, 0.06, doorFace + 0.35))

          if (type === 'shop' && rng() < 0.85) {
            const awningColor = col(['#d95f4a', '#3f7fbf', '#e6a23c', '#4f9a6a', '#8a5fb5'][Math.floor(rng() * 5)])
            awningParts.push(boxPart(rw + 0.6, 0.12, 1.4, awningColor, cx2, 2.6, cz2 + (yaw === 0 ? rd / 2 + 0.7 : 0)))
            // sign board
            const signColor = col(['#e8c24b', '#ffffff', '#d95f4a', '#3f7fbf'][Math.floor(rng() * 4)])
            awningParts.push(boxPart(rw * 0.6, 0.6, 0.1, signColor, cx2, 3.2, cz2 + (yaw === 0 ? rd / 2 + 0.06 : 0)))
          }

          obstacles.push({ x: cx2, z: cz2, w: rw + 0.8, d: rd + 0.8 })

          if (type === 'villa' && rng() < 0.9) {
            this.addTree(trunkParts, leafParts, cx2 + rw / 2 + 2, cz2, rng)
            this.addTree(trunkParts, leafParts, cx2 - rw / 2 - 2, cz2, rng)
          }
        }
      }
    }

    for (const rx of drawRoadXs) {
      for (let z = minZ + 4; z <= maxZ; z += 14 + Math.floor(rng() * 6)) {
        if (rng() < 0.7 && !(rx + roadHalf + 3.2 >= -100 && rx + roadHalf + 3.2 <= 100 && z >= -20 && z <= 80)) this.addTree(trunkParts, leafParts, rx + roadHalf + 3.2, z, rng)
        if (rng() < 0.7 && !(rx - roadHalf - 3.2 >= -100 && rx - roadHalf - 3.2 <= 100 && z >= -20 && z <= 80)) this.addTree(trunkParts, leafParts, rx - roadHalf - 3.2, z, rng)
      }
    }
    for (const rz of drawRoadZs) {
      for (let x = minX + 4; x <= maxX; x += 14 + Math.floor(rng() * 6)) {
        if (rng() < 0.7 && !(x >= -100 && x <= 100 && rz + roadHalf + 3.2 >= -20 && rz + roadHalf + 3.2 <= 80)) this.addTree(trunkParts, leafParts, x, rz + roadHalf + 3.2, rng)
        if (rng() < 0.7 && !(x >= -100 && x <= 100 && rz - roadHalf - 3.2 >= -20 && rz - roadHalf - 3.2 <= 80)) this.addTree(trunkParts, leafParts, x, rz - roadHalf - 3.2, rng)
      }
    }

    const carColors = ['#c94f43', '#2f6fb5', '#e6b84d', '#3f8f5c', '#e8e3da', '#5b3f8c', '#d97b32', '#2a3036', '#1f8a86', '#a3242b', '#ffffff', '#1a1a1a']
    const parkedCount = 3 + Math.floor(rng() * 4)
    for (let p = 0; p < parkedCount; p += 1) {
      const rx = drawRoadXs.length ? drawRoadXs[Math.floor(rng() * drawRoadXs.length)] : centerX
      const rz = drawRoadZs.length ? drawRoadZs[Math.floor(rng() * drawRoadZs.length)] : centerZ
      const side = rng() < 0.5 ? -1 : 1
      const along = (rng() - 0.5) * (CS - 20)
      const yaw = rng() < 0.5 ? 0 : Math.PI / 2
      // Place parked car beside the road, oriented along the road.
      let carX = 0, carZ = 0
      if (yaw === 0) {
        carX = rx + side * (roadHalf + 1.6)
        carZ = rz + along
      } else {
        carX = rx + along
        carZ = rz + side * (roadHalf + 1.6)
      }
      if (carX < minX || carX > maxX || carZ < minZ || carZ > maxZ) continue
      if (carX >= -100 && carX <= 100 && carZ >= -20 && carZ <= 80) continue
      const color = col(carColors[Math.floor(rng() * carColors.length)])
      wallParts.push(boxPart(4.0, 0.7, 1.7, color, carX, 0.45, carZ, 0, yaw))
      roofParts.push(boxPart(2.0, 0.5, 1.5, col('#2a3036'), carX, 1.05, carZ, 0, yaw))
      for (const [wx, wz] of [[-1.3, -0.7], [-1.3, 0.7], [1.3, -0.7], [1.3, 0.7]] as [number, number][]) {
        const cos = Math.cos(yaw)
        const sin = Math.sin(yaw)
        const wheelX = carX + (wx * cos - wz * sin)
        const wheelZ = carZ + (wx * sin + wz * cos)
        trunkParts.push(cylPart(0.28, 0.28, 0.22, 8, col('#1a1a1a'), wheelX, 0.28, wheelZ))
      }
      obstacles.push({ x: carX, z: carZ, w: yaw === 0 ? 4.2 : 2.0, d: yaw === 0 ? 2.0 : 4.2 })
    }

    const addMesh = (parts: THREE.BufferGeometry[], mat: THREE.Material, receiveShadow = true, castShadow = false) => {
      if (!parts.length) return
      const geo = mergeParts(parts)
      if (geo.attributes.position.count === 0) { geo.dispose(); return }
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = castShadow
      mesh.receiveShadow = receiveShadow
      group.add(mesh)
    }

    addMesh(roadParts, this.roadMat)
    addMesh(sidewalkParts, this.sidewalkMat)
    addMesh([...markingParts, ...awningParts], this.accentMat, false, false)
    addMesh(wallParts, this.wallMat)
    addMesh(roofParts, this.roofMat)
    addMesh(windowParts, this.windowMat)
    addMesh(doorParts, this.doorMat)
    addMesh(trunkParts, this.trunkMat)
    addMesh(leafParts, this.leafMat)
    addMesh(lampPostParts, this.lampPostMat)
    addMesh(lampGlassParts, this.lampGlassMat, false, false)

    // Animated pedestrians along sidewalks. Low-detail shared-material people keep draw calls low.
    const pedCount = 2 + Math.floor(rng() * 2)
    for (let p = 0; p < pedCount; p += 1) {
      const axis: 'x' | 'z' = rng() < 0.5 ? 'x' : 'z'
      const road = axis === 'x' ? (drawRoadZs.length ? drawRoadZs[Math.floor(rng() * drawRoadZs.length)] : centerZ) : (drawRoadXs.length ? drawRoadXs[Math.floor(rng() * drawRoadXs.length)] : centerX)
      const side = rng() < 0.5 ? -1 : 1
      const offset = side * (roadHalf + 1.3)
      const start = axis === 'x' ? minX + rng() * CS : minZ + rng() * CS
      const ageRoll = rng()
      const age = ageRoll < 0.10 ? 'child' : ageRoll < 0.26 ? 'teen' : ageRoll < 0.40 ? 'elderly' : 'adult'
      const rig = buildTownHuman(hash2(cx, cz) + p * 1337, { woman: rng() < 0.45, age })
      const pedGroup = rig.root
      if (axis === 'x') {
        pedGroup.position.set(start, 0, road + offset)
      } else {
        pedGroup.position.set(road + offset, 0, start)
      }
      group.add(pedGroup)
      anims.push({
        mesh: pedGroup,
        axis,
        speed: (0.7 + rng() * 0.9) * (rng() < 0.5 ? 1 : -1),
        min: axis === 'x' ? minX + 2 : minZ + 2,
        max: axis === 'x' ? maxX - 2 : maxZ - 2,
        phase: rng() * Math.PI * 2,
        baseY: 0,
        z: road + offset,
        x: road + offset,
        legL: rig.legL,
        legR: rig.legR,
        armL: rig.armL,
        armR: rig.armR,
      })
    }

    const vehicleCount = 2 + Math.floor(rng() * 3)
    const carColors2 = ['#c94f43', '#2f6fb5', '#e6b84d', '#3f8f5c', '#e8e3da', '#5b3f8c', '#d97b32', '#2a3036', '#1f8a86', '#a3242b']
    for (let v = 0; v < vehicleCount; v += 1) {
      const axis: 'x' | 'z' = rng() < 0.5 ? 'x' : 'z'
      const road = axis === 'x' ? (drawRoadZs.length ? drawRoadZs[Math.floor(rng() * drawRoadZs.length)] : centerZ) : (drawRoadXs.length ? drawRoadXs[Math.floor(rng() * drawRoadXs.length)] : centerX)
      const side = rng() < 0.5 ? -1 : 1
      const offset = side * 1.6
      const start = axis === 'x' ? minX + rng() * CS : minZ + rng() * CS
      const vColor = carColors2[Math.floor(rng() * carColors2.length)]
      const vGroup = new THREE.Group()
      const vBody = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.7, 1.7), carPaintMat(vColor))
      vBody.position.y = 0.45
      vBody.castShadow = false
      vGroup.add(vBody)
      const vRoof = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 1.5), townCarRoofMat)
      vRoof.position.y = 1.05
      vGroup.add(vRoof)
      if (axis === 'x') vGroup.position.set(start, 0, road + offset)
      else vGroup.position.set(road + offset, 0, start)
      if (axis === 'z') vGroup.rotation.y = Math.PI / 2
      group.add(vGroup)
      anims.push({
        mesh: vGroup,
        axis,
        speed: (4 + rng() * 6) * (rng() < 0.5 ? 1 : -1),
        min: axis === 'x' ? minX + 2 : minZ + 2,
        max: axis === 'x' ? maxX - 2 : maxZ - 2,
        phase: rng() * Math.PI * 2,
        baseY: 0,
        z: road + offset,
        x: road + offset,
      })
    }

    for (const a of anims) this.anims.push(a)
    if (obstacles.length) this.obstacles = [...this.obstacles, ...obstacles]

    this.scene.add(group)
    this.chunks.set(key, { key, cx, cz, group, obstacles, anims })
  }

  private addTree(trunkParts: THREE.BufferGeometry[], leafParts: THREE.BufferGeometry[], x: number, z: number, rng: () => number): void {
    const h = 3.2 + rng() * 2.4
    const trunkColor = col('#5a3f2a')
    trunkParts.push(cylPart(0.12, 0.22, h, 7, trunkColor, x, h / 2, z))
    const leafColor = col(['#3f9a57', '#5bb85d', '#4a8f4a', '#2f7a4a', '#6aa85a'][Math.floor(rng() * 5)])
    const crown = 1.6 + rng() * 1.4
    leafParts.push(spherePart(crown, 1, 0.75, 1, leafColor, x, h + crown * 0.3, z))
    leafParts.push(spherePart(crown * 0.7, 1, 0.8, 1, leafColor, x + (rng() - 0.5) * 1.2, h + crown * 0.9, z + (rng() - 0.5) * 1.2))
  }
}
