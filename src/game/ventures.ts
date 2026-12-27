import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bakeStaticGroup } from './geometry-bake'
import { buildTree } from './trees'

/**
 * Side ventures around the market: a detailed customer parking lot on the right, and a covered
 * loading dock for delivery vans on the left of the entrance. Everything is built from primitives,
 * procedural textures and instanced parts, then baked into a few draw calls.
 */

export type SupplierId = 'local' | 'wholesale' | 'premium'
export type SupplierInfo = { id: SupplierId; name: string; priceFactor: number; delay: number; note: string }
export const SUPPLIERS: SupplierInfo[] = [
  { id: 'local', name: 'Local supplier', priceFactor: 1, delay: 30, note: 'Base price · van arrives in 30 s' },
  { id: 'wholesale', name: 'Wholesale depot', priceFactor: 0.85, delay: 75, note: '15% cheaper · van arrives in 75 s' },
  { id: 'premium', name: 'Premium distributor', priceFactor: 1.2, delay: 12, note: '20% higher price · van arrives in 12 s' },
]
export const EXPRESS_FACTOR = 1.1
export function supplierById(id: SupplierId): SupplierInfo {
  return SUPPLIERS.find(item => item.id === id) ?? SUPPLIERS[0]
}
/** Cost of one six-item carton from a supplier. Express vans cost 10% more and arrive at once. */
export function cartonPrice(baseCost: number, supplier: SupplierId, express: boolean): number {
  return Math.max(1, Math.round(baseCost * 6 * supplierById(supplier).priceFactor * (express ? EXPRESS_FACTOR : 1)))
}

export const PARKING = {
  centerX: 25, centerZ: 20.4, width: 18.4, depth: 10,
  minX: 15.8, maxX: 34.2, minZ: 15.4, maxZ: 25.4,
  rowZ: [18.1, 22.6] as const, bayX: (column: number) => 18.3 + column * 2.75,
  aisleZ: 20.35, entryX: 25, spots: 12,
} as const
/** Affordable parking capacity by lot level. Capacity limits how many customers can drive in. */
export const PARKING_CAPACITY = [6, 9, 12] as const
export const PARKING_UPGRADE_COST = [0, 1500, 2500] as const

export const SECURITY = { guardCost: 500, cctvCatchChance: 0.65 } as const
export const PARKING_EVENT = { amount: 20000, seconds: 600, key: 'marketday.parking.event20k.v1' } as const
export const USER_GRANT = { amount: 20000, key: 'marketday.usergrant20k.v1' } as const

export type BoardTexture = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture }

const surface = (color: string, roughness = .78, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
const box = (w: number, h: number, d: number, color: string, roughness = .78, metalness = 0): THREE.Mesh => {
  const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), surface(color, roughness, metalness))
  part.castShadow = true
  part.receiveShadow = true
  return part
}
const at = (mesh: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => { mesh.position.set(x, y, z); return mesh }

function board(width: number, height: number): BoardTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return { canvas, ctx, texture }
}

type TextLine = { text: string; size: number; color: string; y: number }
function paintBoard(target: BoardTexture, background: string, lines: TextLine[]): void {
  const { ctx, canvas } = target
  if (!ctx) return
  try {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.textAlign = 'center'
    for (const line of lines) {
      ctx.fillStyle = line.color
      ctx.font = `bold ${line.size}px system-ui`
      ctx.fillText(line.text, canvas.width / 2, line.y, canvas.width - 16)
    }
    target.texture.needsUpdate = true
  } catch { /* test canvas stubs */ }
}

function signMesh(target: BoardTexture, w: number, h: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: target.texture, side: THREE.DoubleSide }))
  mesh.userData.dynamic = true
  return mesh
}

/** Dynamic parking sign: the game repaints it with the free-space count. */
export function paintParkingSign(target: BoardTexture, free: number, spaces: number): void {
  paintBoard(target, '#123f36', [
    { text: 'CUSTOMER PARKING', size: 44, color: '#ffe8b0', y: 70 },
    { text: `${Math.max(0, free)} FREE / ${spaces} SPACES`, size: 58, color: free > 0 ? '#8ef0a4' : '#ff8d7a', y: 158 },
    { text: 'FREE PARKING · WALK TO THE MARKET', size: 26, color: '#cfe7db', y: 222 },
  ])
}

// ─── Procedural texture helpers (no image files, no DOM needed) ─────────────

const hash2 = (x: number, y: number, seed = 0): number => {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 982451653)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  n = (n ^ (n >>> 16)) >>> 0
  return n / 4294967296
}

function dataTexture(
  width: number, height: number, seed: number,
  shade: (x: number, y: number, noise: (dx: number, dy: number) => number) => [number, number, number],
  repeatX = 1, repeatY = 1, srgb = true,
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const noise = (dx: number, dy: number): number => hash2((x + dx) & (width - 1), (y + dy) & (height - 1), seed)
    const [r, g, b] = shade(x, y, noise)
    const index = (y * width + x) * 4
    data[index] = Math.max(0, Math.min(255, r))
    data[index + 1] = Math.max(0, Math.min(255, g))
    data[index + 2] = Math.max(0, Math.min(255, b))
    data[index + 3] = 255
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace
  texture.repeat.set(repeatX, repeatY)
  texture.needsUpdate = true
  return texture
}

/** Weathered asphalt: dark aggregate, pale stones and fine cracks. Use as map, bump and roughness. */
function asphaltTexture(repeatX: number, repeatY: number): THREE.DataTexture {
  return dataTexture(128, 128, 4242, (x, y, noise) => {
    const grain = noise(0, 0)
    const speck = noise(3, 5)
    const crack = Math.abs(Math.sin((x * 0.11 + y * 0.07) + grain * 2.2)) < 0.035 ? 0.72 : 1
    const v = (44 + grain * 26 + (speck > 0.94 ? 34 : 0)) * crack
    return [v, v + 2, v + 5]
  }, repeatX, repeatY)
}

/** Poured concrete with soft mottling for curbs, islands and plinths. */
function concreteTexture(repeatX: number, repeatY: number): THREE.DataTexture {
  return dataTexture(64, 64, 717, (_x, _y, noise) => {
    const v = 166 + noise(0, 0) * 26 + noise(4, 9) * 10
    return [v, v, v - 5]
  }, repeatX, repeatY)
}

/** Painted road-marking white with worn patches. */
function markingTexture(): THREE.DataTexture {
  return dataTexture(64, 64, 99, (_x, _y, noise) => {
    const wear = noise(0, 0) > 0.86 ? 0.82 : 1
    const v = (236 + noise(2, 2) * 14) * wear
    return [v, v - 3, v - 12]
  }, 1, 3)
}

/** Lamp lens emissive map: warm glowing panel inside a dark frame. */
function lampLensTexture(): THREE.DataTexture {
  const texture = dataTexture(64, 64, 5, (x, y) => {
    const dx = Math.abs(x - 31.5) / 32, dy = Math.abs(y - 31.5) / 32
    const frame = Math.max(dx, dy) > 0.86 || dx < 0.07 || dy < 0.07
    const glow = Math.max(0, 1 - Math.max(dx, dy) * 1.15)
    const v = frame ? 24 : 140 + glow * 115
    return [v, v * 0.86, frame ? 20 : v * 0.58]
  }, 1, 1)
  return texture
}

type Instance = { matrix: THREE.Matrix4 }
const dummy = new THREE.Object3D()
function addInstance(list: Instance[], x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0): void {
  dummy.position.set(x, y, z)
  dummy.rotation.set(rx, ry, rz)
  dummy.scale.set(sx, sy, sz)
  dummy.updateMatrix()
  list.push({ matrix: dummy.matrix.clone() })
}
function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, list: Instance[], cast = false, receive = true): THREE.InstancedMesh | undefined {
  if (!list.length) return undefined
  const mesh = new THREE.InstancedMesh(geometry, material, list.length)
  list.forEach((item, index) => mesh.setMatrixAt(index, item.matrix))
  mesh.instanceMatrix.needsUpdate = true
  mesh.castShadow = cast
  mesh.receiveShadow = receive
  return mesh
}

export type ParkingBuild = {
  group: THREE.Group
  sign: BoardTexture
  boom: THREE.Group
  lamps: THREE.MeshStandardMaterial[]
  lights: THREE.PointLight[]
  pools: THREE.MeshBasicMaterial[]
}

/** Right side of the market: realistic paved customer parking with textured asphalt, painted bays,
 *  wheel stops, lights with real falloff, light pools, a moving boom barrier, signs and landscaping. */
export function buildParkingLot(): ParkingBuild {
  const group = new THREE.Group()
  group.name = 'customer-parking-lot'
  const { centerX, centerZ, width, depth, minX, maxX, minZ, maxZ, entryX } = PARKING
  const lamps: THREE.MeshStandardMaterial[] = []
  const lights: THREE.PointLight[] = []
  const pools: THREE.MeshBasicMaterial[] = []

  // ── Textured asphalt pad and entry drive.
  const lotMap = asphaltTexture(5.5, 3)
  const lotMaterial = new THREE.MeshStandardMaterial({ map: lotMap, bumpMap: lotMap, bumpScale: .035, roughnessMap: lotMap, roughness: .94, metalness: .04, color: '#d9dde0' })
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), lotMaterial)
  lot.rotation.x = -Math.PI / 2
  lot.position.set(centerX, .012, centerZ)
  lot.receiveShadow = true
  group.add(lot)
  const driveMap = asphaltTexture(1.6, .8)
  const driveway = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 1.6), new THREE.MeshStandardMaterial({ map: driveMap, bumpMap: driveMap, bumpScale: .03, roughness: .9, color: '#cfd3d6' }))
  driveway.rotation.x = -Math.PI / 2
  driveway.position.set(entryX, .016, maxZ + .74)
  driveway.receiveShadow = true
  group.add(driveway)

  // ── Curbs, island and concrete edges.
  const curbMap = concreteTexture(4, 1)
  const curbMat = new THREE.MeshStandardMaterial({ map: curbMap, bumpMap: curbMap, bumpScale: .02, color: '#c9c7bb', roughness: .86 })
  const addCurb = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), curbMat)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  addCurb(.28, .24, depth, minX, .12, centerZ)
  addCurb(.28, .24, depth, maxX, .12, centerZ)
  addCurb(width, .24, .28, centerX, .12, minZ)
  addCurb(width, .24, .28, centerX, .12, maxZ)
  // Yellow painted curb edge along the front.
  group.add(at(box(width - .5, .045, .06, '#e9c33f', .62), centerX, .27, maxZ - .12))
  // Raised concrete entry island with curb.
  addCurb(1.1, .26, 3.4, entryX - 2.55, .13, maxZ - .1)
  group.add(at(box(.92, .05, 3.1, '#e7d9b4', .78), entryX - 2.55, .29, maxZ - .1))

  // ── Instanced bay markings: 12 bays, two side lines and a front cross bar each.
  const markingMap = markingTexture()
  const markingMat = new THREE.MeshStandardMaterial({ map: markingMap, roughness: .72, color: '#f2f0e6' })
  const lines: Instance[] = []
  for (const z of PARKING.rowZ) {
    for (let column = 0; column < 6; column += 1) {
      const x = PARKING.bayX(column)
      for (const side of [-1, 1]) addInstance(lines, x + side * 1.16, .052, z, .1, .012, 4.5)
    }
  }
  // Cross aisle lines and hatched keep-clear box in front of the entry.
  addInstance(lines, centerX, .052, PARKING.aisleZ, width - 1.2, .012, .12)
  addInstance(lines, centerX, .052, PARKING.aisleZ + 2.0, width - 1.2, .012, .1)
  const lineMesh = instanced(new THREE.BoxGeometry(1, 1, 1), markingMat, lines)
  if (lineMesh) group.add(lineMesh)

  // Zebra crossing across the entry drive.
  const zebra: Instance[] = []
  for (let i = 0; i < 6; i += 1) addInstance(zebra, entryX - 2.0 + i * .8, .055, maxZ + .7, .42, .012, 1.5)
  const zebraMesh = instanced(new THREE.BoxGeometry(1, 1, 1), markingMat, zebra)
  if (zebraMesh) group.add(zebraMesh)

  // ── Instanced wheel stops with yellow reflector strips.
  const stops: Instance[] = []
  const stopsYellow: Instance[] = []
  const stopMat = new THREE.MeshStandardMaterial({ map: concreteTexture(1, 1), color: '#dedacb', roughness: .88 })
  for (const [rowIndex, z] of PARKING.rowZ.entries()) {
    for (let column = 0; column < 6; column += 1) {
      const x = PARKING.bayX(column)
      const stopZ = z + (rowIndex === 0 ? 1.85 : -1.85)
      addInstance(stops, x, .085, stopZ, 1.9, .17, .24)
      addInstance(stopsYellow, x, .172, stopZ, .5, .015, .05)
    }
  }
  const stopMesh = instanced(new THREE.BoxGeometry(1, 1, 1), stopMat, stops, true, true)
  if (stopMesh) group.add(stopMesh)
  const stopYellowMesh = instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#f0c63f', roughness: .5 }), stopsYellow)
  if (stopYellowMesh) group.add(stopYellowMesh)

  // ── Lane arrow into the lot and two directions on the entry.
  const arrow = new THREE.Shape()
  arrow.moveTo(-.35, -.7); arrow.lineTo(.35, -.7); arrow.lineTo(.35, .05); arrow.lineTo(.85, .05); arrow.lineTo(0, 1.05); arrow.lineTo(-.85, .05); arrow.lineTo(-.35, .05); arrow.closePath()
  const arrowGeometry = new THREE.ShapeGeometry(arrow)
  const arrowMat = new THREE.MeshStandardMaterial({ map: markingMap, roughness: .72, color: '#efece2' })
  const addArrow = (x: number, z: number, yaw: number, mat: THREE.Material = arrowMat): void => {
    const mesh = new THREE.Mesh(arrowGeometry, mat)
    mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = yaw; mesh.position.set(x, .056, z)
    group.add(mesh)
  }
  addArrow(entryX + 1.9, maxZ + .72, Math.PI)
  addArrow(entryX - 1.3, 21.9, 0, arrowMat)
  addArrow(PARKING.bayX(2), PARKING.aisleZ + .55, -Math.PI / 2)
  addArrow(PARKING.bayX(4), PARKING.aisleZ - .9, Math.PI / 2)

  // ── Boom barrier: housing, striped arm and status lamp.
  const islandX = entryX - 2.55
  const barrierBody = box(.62, 1.05, .62, '#e7d9b4', .72)
  barrierBody.position.set(islandX, .82, maxZ - .35)
  group.add(barrierBody)
  group.add(at(box(.66, .18, .66, '#b3261e', .55), islandX, 1.42, maxZ - .35))
  const boom = new THREE.Group()
  boom.name = 'parking-boom'
  boom.position.set(islandX + .2, 1.18, maxZ - .35)
  const arm = new THREE.Group()
  const armSegments = 7
  for (let i = 0; i < armSegments; i += 1) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(3.9 / armSegments, .1, .09), surface(i % 2 === 0 ? '#f3f0e8' : '#d1342b', .52))
    seg.position.x = (i + .5) * (3.9 / armSegments)
    seg.castShadow = true
    arm.add(seg)
  }
  arm.position.x = -.1
  arm.rotation.z = 1.12
  boom.add(arm)
  boom.userData.dynamic = true
  const boomLamp = new THREE.Mesh(new THREE.SphereGeometry(.075, 10, 8), new THREE.MeshStandardMaterial({ color: '#ff8b7d', emissive: '#ff3b2e', emissiveIntensity: 1.4, roughness: .4 }))
  boomLamp.position.set(-.26, .42, .2)
  boom.add(boomLamp)
  group.add(boom)

  // ── Pay station and big "P" pole sign at the entry.
  const payBody = box(.5, 1.25, .42, '#2e6f5e', .55, .2)
  payBody.position.set(entryX + 2.9, .78, maxZ - .55)
  group.add(payBody)
  const payScreen = new THREE.Mesh(new THREE.PlaneGeometry(.32, .24), new THREE.MeshStandardMaterial({ color: '#0e2a25', emissive: '#38d47e', emissiveIntensity: .7, roughness: .3 }))
  payScreen.position.set(entryX + 2.9, 1.12, maxZ - .33)
  group.add(payScreen)
  group.add(at(box(.58, .14, .5, '#1f4f44', .5), entryX + 2.9, 1.48, maxZ - .55))
  const pCanvas = board(256, 256)
  paintBoard(pCanvas, '#1a5fa8', [
    { text: 'P', size: 190, color: '#ffffff', y: 192 },
    { text: 'CUSTOMER PARKING', size: 30, color: '#dcecff', y: 32 },
  ])
  const pBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), new THREE.MeshStandardMaterial({ map: pCanvas.texture, roughness: .4, side: THREE.DoubleSide }))
  pBoard.position.set(entryX + 3.9, 3.15, maxZ - .3)
  pBoard.rotation.y = .35
  group.add(pBoard)
  group.add(at(box(.14, 3.1, .14, '#3a4547', .5, .4), entryX + 3.9, 1.55, maxZ - .3))
  group.add(at(box(.5, .16, .5, '#b4b5aa', .8), entryX + 3.9, .08, maxZ - .3))

  // ── Lamp posts: textured emissive lens, radial light pool and a real point light with falloff.
  const lensMap = lampLensTexture()
  const lampSpots: [number, number][] = [
    [minX + 1.1, minZ + 1.0], [maxX - 1.1, minZ + 1.0], [minX + 1.1, maxZ - .9], [maxX - 1.1, maxZ - .9],
  ]
  const lampPosts: Instance[] = []
  const lampArms: Instance[] = []
  const lampHeads: Instance[] = []
  const lampCaps: Instance[] = []
  const poleMat = new THREE.MeshStandardMaterial({ color: '#33403f', metalness: .72, roughness: .34 })
  for (const [x, z] of lampSpots) {
    addInstance(lampPosts, x, 2.3, z, 1, 1, 1)
    const towardZ = z < centerZ ? .48 : -.48
    addInstance(lampArms, x, 4.55, z + towardZ, .08, .08, 1.0)
    addInstance(lampHeads, x, 4.66, z + towardZ * 1.8, .54, .14, .54)
    addInstance(lampCaps, x, 4.76, z + towardZ * 1.8, .66, .06, .66)
    // Base plinth.
    addInstance(lampCaps, x, .14, z, 1.5, 1.6, 1.5)
  }
  const postMesh = instanced(new THREE.CylinderGeometry(.09, .13, 4.6, 10), poleMat, lampPosts, true, true)
  if (postMesh) group.add(postMesh)
  const armMesh = instanced(new THREE.BoxGeometry(1, 1, 1), poleMat, lampArms, true, false)
  if (armMesh) group.add(armMesh)
  const capMesh = instanced(new THREE.BoxGeometry(1, 1, 1), poleMat, lampCaps, true, false)
  if (capMesh) group.add(capMesh)
  const lensMat = new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#ffd489', emissiveMap: lensMap, emissiveIntensity: 1.6, roughness: .28, metalness: .05 })
  lamps.push(lensMat)
  const headMesh = instanced(new THREE.BoxGeometry(1, 1, 1), lensMat, lampHeads)
  if (headMesh) group.add(headMesh)
  // Soft radial pool texture on the ground under each lamp.
  const poolTex = dataTexture(64, 64, 31, (x, y) => {
    const d = Math.hypot(x - 31.5, y - 31.5) / 32
    const v = Math.max(0, 1 - d) ** 2 * 255
    return [v, v * .82, v * .5]
  }, 1, 1)
  const poolGeo = new THREE.CircleGeometry(4.2, 28)
  for (const [x, z] of lampSpots) {
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: .04, blending: THREE.AdditiveBlending, depthWrite: false, color: '#ffe2a8' })
    const pool = new THREE.Mesh(poolGeo, poolMat)
    pool.rotation.x = -Math.PI / 2
    pool.position.set(x, .062, z + (z < centerZ ? 1.8 : -1.8))
    pool.renderOrder = 2
    pool.userData.dynamic = true
    group.add(pool)
    pools.push(poolMat)
    const light = new THREE.PointLight('#ffd9a0', 0, 15, 2)
    light.position.set(x, 4.4, z + (z < centerZ ? 1.2 : -1.2))
    group.add(light)
    lights.push(light)
  }

  // ── Drain grates and oil stains for a lived-in, realistic surface.
  const drains: Instance[] = []
  for (const x of [PARKING.bayX(0) - 1.4, PARKING.bayX(3), PARKING.bayX(5) + 1.4]) addInstance(drains, x, .046, PARKING.aisleZ + .95, 1.1, .02, .34)
  const drainMesh = instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#22282b', roughness: .55, metalness: .55 }), drains)
  if (drainMesh) group.add(drainMesh)
  const stainMat = new THREE.MeshBasicMaterial({ color: '#11171a', transparent: true, opacity: .22, depthWrite: false })
  const stainGeo = new THREE.CircleGeometry(.62, 14)
  for (const [x, z, s] of [[PARKING.bayX(1) + .4, 18.6, 1], [PARKING.bayX(4) - .5, 22.2, 1.3], [PARKING.bayX(2) - .3, 21.6, .8], [PARKING.bayX(5) + .2, 17.7, .9]] as [number, number, number][]) {
    const stain = new THREE.Mesh(stainGeo, stainMat)
    stain.rotation.x = -Math.PI / 2; stain.rotation.z = x * 1.7
    stain.scale.set(s, s * .62, 1)
    stain.position.set(x, .044, z)
    group.add(stain)
  }
  // Two shallow rain puddles with glossy reflections.
  const puddleMat = new THREE.MeshPhysicalMaterial({ color: '#2a3438', roughness: .05, metalness: .35, transparent: true, opacity: .55, clearcoat: 1, clearcoatRoughness: .02, depthWrite: false })
  for (const [x, z, sx, sz] of [[22.6, 20.5, 1.5, .7], [29.1, 23.6, 1.1, .5]] as [number, number, number, number][]) {
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 22), puddleMat)
    puddle.rotation.x = -Math.PI / 2
    puddle.scale.set(sx, sz, 1)
    puddle.position.set(x, .041, z)
    group.add(puddle)
  }

  // ── Landscaping along the outer edges: low hedge and instanced trees in planters.
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#3f7a4a', roughness: .95 })
  const planterMat = new THREE.MeshStandardMaterial({ map: concreteTexture(2, 1), color: '#b9b6a8', roughness: .88 })
  for (const side of [-1, 1]) {
    const x = side < 0 ? minX - .95 : maxX + .95
    group.add(at(box(.8, .42, 7.4, '#b9b6a8', .85), x, .21, centerZ))
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(.66, .72, 7.0), hedgeMat)
    hedge.position.set(x, .74, centerZ); hedge.castShadow = true; hedge.receiveShadow = true
    group.add(hedge)
  }
  void planterMat
  const treeSpots: [number, number][] = [
    [minX - 1.0, 16.6], [minX - 1.0, 24.2], [maxX + 1.0, 16.6], [maxX + 1.0, 24.2],
    [minX + 1.6, minZ - .9], [maxX - 1.6, minZ - .9],
  ]
  treeSpots.forEach(([x, z], index) => {
    // Every planter gets its own tree: unique trunk, branches and crown from a seed.
    const tree = buildTree(9300 + index * 137, { scale: index < 4 ? 0.94 : 0.84 })
    tree.position.set(x, 0, z)
    group.add(tree)
  })

  // ── Instanced safety bollards at the entry corners.
  const bollards: Instance[] = []
  const bollardCaps: Instance[] = []
  for (const x of [entryX - 4.1, entryX + 1.6, entryX + 4.2]) {
    addInstance(bollards, x, .45, maxZ - .25, 1, 1, 1)
    addInstance(bollardCaps, x, .78, maxZ - .25, 1, 1, 1)
  }
  const bollardMesh = instanced(new THREE.CylinderGeometry(.09, .11, .9, 10), new THREE.MeshStandardMaterial({ color: '#e9c33f', roughness: .5, metalness: .2 }), bollards, true, true)
  if (bollardMesh) group.add(bollardMesh)
  const bollardCapMesh = instanced(new THREE.CylinderGeometry(.095, .095, .14, 10), new THREE.MeshStandardMaterial({ color: '#23282b', roughness: .6 }), bollardCaps)
  if (bollardCapMesh) group.add(bollardCapMesh)

  // ── Shopping cart return with a small shelter roof and carts.
  for (const x of [minX + .75, minX + 3.0]) group.add(at(box(.1, 2.1, .1, '#3a4547', .5, .4), x, 1.05, minZ + .65))
  group.add(at(box(2.9, .12, 1.3, '#2e6f5e', .6), minX + 1.88, 2.15, minZ + .72))
  group.add(at(box(3.0, .05, .16, '#d7f36b', .5), minX + 1.88, 2.1, minZ + .1))
  group.add(at(box(2.9, .5, .14, '#2e6f5e', .6), minX + 1.88, .65, minZ + 1.2))
  for (let i = 0; i < 4; i += 1) {
    const cart = buildCartMesh()
    cart.position.set(minX + 1.0 + i * .58, 0, minZ + .8)
    cart.rotation.y = Math.PI / 2
    group.add(cart)
  }

  // ── Live capacity sign facing the market apron.
  const sign = board(512, 256)
  paintParkingSign(sign, PARKING_CAPACITY[0], PARKING_CAPACITY[0])
  const signBoard = signMesh(sign, 4.2, 2.1)
  signBoard.rotation.y = -Math.PI / 2
  signBoard.position.set(minX - .22, 2.9, maxZ - 1.4)
  group.add(signBoard)
  group.add(at(box(.18, 3.9, .18, '#3a4547', .5, .4), minX - .12, 1.95, maxZ - .35))
  group.add(at(box(.18, 3.9, .18, '#3a4547', .5, .4), minX - .12, 1.95, maxZ - 2.45))
  group.add(at(box(1.3, .12, .12, '#3a4547', .5, .4), minX + .4, 3.98, maxZ - 1.4))

  bakeStaticGroup(group, { plainStandard: true, skip: mesh => mesh.userData.dynamic === true || hasDynamicParent(mesh) })
  return { group, sign, boom: arm, lamps, lights, pools }
}

function hasDynamicParent(mesh: THREE.Object3D): boolean {
  for (let node: THREE.Object3D | null = mesh; node; node = node.parent) if (node.userData.dynamic === true) return true
  return false
}

function buildCartMesh(): THREE.Group {
  const cart = new THREE.Group()
  const color = '#c9d2cf'
  const body = box(.62, .42, .88, color, .5, .55)
  body.position.y = .72
  cart.add(body)
  const inner = box(.54, .3, .8, '#8f9c98', .6, .5)
  inner.position.y = .76
  cart.add(inner)
  const handle = box(.9, .06, .06, '#e2574b', .5, .3)
  handle.position.set(0, 1.0, -.44)
  cart.add(handle)
  for (const x of [-.5, .5]) {
    const bar = box(.05, .05, .9, '#9ba7a3', .5, .55)
    bar.position.set(x, 1.0, -.44)
    cart.add(bar)
  }
  for (const x of [-.28, .28]) for (const z of [-.34, .34]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .06, 10), surface('#22282a', .7))
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(x, .09, z)
    cart.add(wheel)
  }
  const leg = box(.05, .2, .8, '#9ba7a3', .5, .55)
  leg.position.set(0, .28, 0)
  cart.add(leg)
  bakeStaticGroup(cart, { plainStandard: true })
  return cart
}

/** Covered loading dock with storage racks beside the outdoor supplier pallet. */
export function buildLoadingDock(): { group: THREE.Group; obstacles: { x: number; z: number; w: number; d: number }[] } {
  const group = new THREE.Group()
  group.name = 'warehouse-loading-dock'
  const obstacles: { x: number; z: number; w: number; d: number }[] = []
  const post = '#48585a'
  for (const x of [1.4, 12.6]) for (const z of [16.4, 23.0]) group.add(at(box(.22, 3.8, .22, post, .5, .5), x, 1.9, z))
  group.add(at(box(11.9, .22, 7.3, '#2f6f7a', .6, .1), 7.0, 3.9, 19.7))
  group.add(at(box(11.9, .22, .7, '#e9e4d2', .7), 7.0, 3.82, 16.25))
  group.add(at(box(6.2, .05, 3.3, '#e7bd55', .7), 10.4, .022, 20.6))
  // Storage racks along the dock edge with labelled cartons waiting for the shelves.
  for (const x of [12.35, 13.35]) {
    group.add(at(box(.18, 2.4, .18, '#3d4a4e', .5, .5), x - .12, 1.2, 17.4))
    group.add(at(box(.18, 2.4, .18, '#3d4a4e', .5, .5), x - .12, 1.2, 20.0))
    for (const y of [.35, 1.1, 1.85, 2.35]) group.add(at(box(.9, .07, 2.8, '#7d8a8d', .5, .4), x, y, 18.7))
    for (let shelf = 0; shelf < 3; shelf += 1) for (let b = 0; b < 2; b += 1) {
      group.add(at(box(.62, .46, .7, b % 2 ? '#b88a5a' : '#c79b6a', .94), x, .35 + shelf * .75 + .26, 17.7 + b * .95))
    }
  }
  obstacles.push({ x: 12.85, z: 18.7, w: 2.1, d: 3.1 })
  const sign = board(512, 128)
  paintBoard(sign, '#154c44', [
    { text: 'WAREHOUSE · LOADING BAY', size: 40, color: '#ffe8b0', y: 54 },
    { text: 'UNLOAD VANS · STORE CARTONS · STOCK SHELVES', size: 22, color: '#cfe7db', y: 100 },
  ])
  const signBoard = signMesh(sign, 6.2, 1.55)
  signBoard.rotation.y = Math.PI
  signBoard.position.set(10.2, 3.25, 23.16)
  group.add(signBoard)
  bakeStaticGroup(group, { plainStandard: true, skip: mesh => mesh.userData.dynamic === true || hasDynamicParent(mesh) })
  return { group, obstacles }
}

// ─── Vehicles ────────────────────────────────────────────────────────────────

const paintCache = new Map<string, THREE.MeshPhysicalMaterial>()
const vehicleGlass = new THREE.MeshPhysicalMaterial({ color: '#243a48', roughness: .06, metalness: .15, clearcoat: .85, clearcoatRoughness: .03, envMapIntensity: .9, transparent: true, opacity: .78, depthWrite: false })
const trimMat = new THREE.MeshStandardMaterial({ color: '#121518', roughness: .55, metalness: .35 })
const chromeMat = new THREE.MeshStandardMaterial({ color: '#d7dde0', roughness: .16, metalness: .95 })
const vehicleLight = new THREE.MeshStandardMaterial({ color: '#fffdf4', emissive: '#fff1c8', emissiveIntensity: 1.5, roughness: .18, metalness: .1 })
const vehicleTail = new THREE.MeshStandardMaterial({ color: '#e0372c', emissive: '#ff2414', emissiveIntensity: 1.15, roughness: .25, metalness: .1 })
const leatherMat = new THREE.MeshStandardMaterial({ color: '#6b523c', roughness: .78, metalness: 0 })
const interiorTrimMat = new THREE.MeshStandardMaterial({ color: '#1e2023', roughness: .64, metalness: .08 })
const headlinerMat = new THREE.MeshStandardMaterial({ color: '#8e8880', roughness: .92, metalness: 0 })
const screenMat = new THREE.MeshStandardMaterial({ color: '#0e2a2c', emissive: '#5ad8c8', emissiveIntensity: .42, roughness: .28, metalness: .05 })
const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .4, metalness: .5 })
const vanWhitePaint = new THREE.MeshPhysicalMaterial({ color: '#f1ede1', roughness: .3, metalness: .25, clearcoat: .8, clearcoatRoughness: .15 })
const vanGreenPaint = new THREE.MeshPhysicalMaterial({ color: '#2f7d6b', roughness: .3, metalness: .25, clearcoat: .8, clearcoatRoughness: .15 })

function paint(color: string): THREE.MeshPhysicalMaterial {
  let value = paintCache.get(color)
  if (!value) {
    value = new THREE.MeshPhysicalMaterial({ color, roughness: .24, metalness: .55, clearcoat: .95, clearcoatRoughness: .07, envMapIntensity: 1.25 })
    paintCache.set(color, value)
  }
  return value
}

const CAR_COLORS = ['#c94f43', '#2f6fb5', '#e6b84d', '#3f8f5c', '#e8e3da', '#5b3f8c', '#d97b32', '#2a3036', '#1f8a86', '#a3242b']
/** Paint of the player's own car, parked outside the market. */
export const PERSONAL_CAR_COLOR = '#c99a2e'

/** Extrude a side profile (z = length, y = height) into a rounded car-width shell. */
function extrudeProfile(points: [number, number][], width: number, bevel: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape()
  points.forEach(([z, y], index) => {
    if (index === 0) shape.moveTo(z, y)
    else shape.lineTo(z, y)
  })
  shape.closePath()
  const depth = Math.max(.04, width - bevel * 2)
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10, steps: 1 })
  geo.translate(0, 0, -depth / 2)
  geo.rotateY(-Math.PI / 2)
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, material)
  mesh.castShadow = true
  mesh.receiveShadow = false
  return mesh
}

function tintGeometry(geo: THREE.BufferGeometry, color: THREE.Color | string): THREE.BufferGeometry {
  const value = typeof color === 'string' ? new THREE.Color(color) : color
  const count = geo.attributes.position.count
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    data[i * 3] = value.r
    data[i * 3 + 1] = value.g
    data[i * 3 + 2] = value.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(data, 3))
  return geo
}

const PLATE_FONT: Record<string, string[]> = {
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
}

/** Number plate with a blue IND strip and block letters, painted into a small DataTexture. */
function plateTexture(): THREE.DataTexture {
  const w = 128, h = 32, data = new Uint8Array(w * h * 4)
  const text = 'MH12AB2026'
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    let r = 242, g = 238, b = 222
    if (x < 2 || y < 2 || x > w - 3 || y > h - 3) { r = 28; g = 32; b = 36 }
    else if (x < 8) { r = 30; g = 64; b = 132 }
    else if (y >= 9 && y <= 22) {
      const col = x - 10
      if (col >= 0) {
        const cell = Math.floor(col / 11), inCell = col % 11
        if (cell < text.length && inCell < 10 && inCell % 2 === 0) {
          const gx = inCell / 2, gy = Math.floor((y - 9) / 2)
          const row = PLATE_FONT[text[cell]]?.[gy]
          if (row && row[gx] === '1') { r = 24; g = 26; b = 30 }
        }
      }
    }
    const i = (y * w + x) * 4
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255
  }
  const texture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}
const plateMat = new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: .5, metalness: .05 })

/** One alloy wheel, merged into a single vertex-coloured mesh so it can spin and steer. */
function makeCarWheel(x: number, z: number): THREE.Group {
  const wheel = new THREE.Group()
  wheel.position.set(x, .35, z)
  const parts: THREE.BufferGeometry[] = []
  const add = (geo: THREE.BufferGeometry, color: string): void => { parts.push(tintGeometry(geo, color)) }
  const tire = new THREE.CylinderGeometry(.35, .35, .24, 24)
  tire.rotateZ(Math.PI / 2)
  add(tire, '#15171a')
  for (const side of [-1, 1]) {
    const shoulder = new THREE.CylinderGeometry(.335, .345, .035, 24)
    shoulder.rotateZ(Math.PI / 2)
    shoulder.translate(side * .112, 0, 0)
    add(shoulder, '#23262b')
    const lip = new THREE.TorusGeometry(.238, .02, 8, 24)
    lip.rotateY(Math.PI / 2)
    lip.translate(side * .118, 0, 0)
    add(lip, '#c9d0d5')
  }
  // Brake disc sits behind the spokes.
  const brake = new THREE.CylinderGeometry(.195, .195, .03, 20)
  brake.rotateZ(Math.PI / 2)
  brake.translate(-.07, 0, 0)
  add(brake, '#5a6065')
  // Five alloy spokes radiating from the centre.
  for (let i = 0; i < 5; i += 1) {
    const spoke = new THREE.BoxGeometry(.24, .365, .058)
    spoke.rotateX((i / 5) * Math.PI * 2)
    add(spoke, '#aeb6bb')
  }
  const hub = new THREE.CylinderGeometry(.072, .078, .26, 14)
  hub.rotateZ(Math.PI / 2)
  add(hub, '#dde2e5')
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (const part of parts) part.dispose()
  const mesh = new THREE.Mesh(merged, wheelMat)
  mesh.castShadow = true
  wheel.add(mesh)
  return wheel
}

function bar(from: THREE.Vector3, to: THREE.Vector3, thickness: number, material: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from)
  const length = dir.length()
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, length, thickness), material)
  mesh.position.copy(from).add(to).multiplyScalar(.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  mesh.castShadow = true
  return mesh
}

/** Realistic customer car with clearcoat paint, sculpted body, tinted glass, a full cabin
 *  interior (seats, dashboard, steering wheel, screens), alloy wheels, chrome trim and glowing
 *  lights. Faces +z; wheels spin through userData.wheels and front wheels steer through
 *  userData.frontWheels. The player's personal car uses the same builder with `personal: true`. */
export function buildCarMesh(color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)], options: { personal?: boolean } = {}): THREE.Group {
  const car = new THREE.Group()
  car.name = options.personal ? 'personal-car' : 'customer-car'
  const bodyPaint = paint(color)
  const shell = new THREE.Group()
  car.add(shell)

  // Lower body: sculpted profile from rear bumper to nose.
  // The profile dips to the cabin floor between the cowl and the rear deck: the body is a
  // real tub with an open cabin, so seats, dashboard and the driver camera sit inside it.
  shell.add(extrudeProfile([
    [-2.12, .34], [2.0, .34], [2.2, .52], [2.12, .8], [1.15, .95], [.58, 1.0],
    [.56, .5], [-1.6, .5], [-1.6, 1.02], [-2.04, .93], [-2.2, .78], [-2.2, .5],
  ], 1.8, .075, bodyPaint))
  // Painted door skins, rear arch tops and beltline strips close the sides of the cabin.
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(.1, .44, 1.5), bodyPaint)
    door.position.set(side * .85, .72, -.15)
    shell.add(door)
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(.1, .17, .92), bodyPaint)
    archTop.position.set(side * .85, .855, -1.34)
    shell.add(archTop)
    const beltStrip = new THREE.Mesh(new THREE.BoxGeometry(.11, .1, 2.2), bodyPaint)
    beltStrip.position.set(side * .85, .965, -.51)
    shell.add(beltStrip)
    // Painted wheel-arch lips.
    for (const wheelZ of [-1.34, 1.34]) {
      const lip = new THREE.Mesh(new THREE.TorusGeometry(.43, .035, 6, 16, Math.PI), bodyPaint)
      lip.rotation.y = Math.PI / 2
      lip.position.set(side * .9, .36, wheelZ)
      shell.add(lip)
    }
  }
  // Shoulder crease line along both sides (subtle highlight).
  for (const side of [-1, 1]) {
    const crease = new THREE.Mesh(new THREE.BoxGeometry(.02, .035, 3.4), chromeMat)
    crease.position.set(side * .9, .9, -.2)
    shell.add(crease)
  }

  // Tinted glass canopy: ambient cabin visible through it.
  shell.add(extrudeProfile([
    [.62, .99], [.08, 1.44], [-.88, 1.44], [-1.62, 1.02],
  ], 1.56, .045, vehicleGlass))
  // Painted roof panel over the glass.
  shell.add(extrudeProfile([
    [.14, 1.42], [.1, 1.485], [-.9, 1.485], [-.96, 1.42],
  ], 1.5, .035, bodyPaint))
  // Dark rubber seals frame the windshield and rear window.
  for (const [z, y, tilt, width] of [[.635, 1.0, -.68, 1.52], [-1.62, 1.015, .64, 1.5]] as [number, number, number, number][]) {
    const seal = new THREE.Mesh(new THREE.BoxGeometry(width, .045, .055), trimMat)
    seal.position.set(0, y, z)
    seal.rotation.x = tilt
    shell.add(seal)
  }
  for (const side of [-1, 1]) {
    const roofRail = new THREE.Mesh(new THREE.BoxGeometry(.035, .03, 1.02), trimMat)
    roofRail.position.set(side * .762, 1.46, -.4)
    shell.add(roofRail)
  }
  // A, B and C pillars frame the side glass.
  for (const side of [-1, 1]) {
    const x = side * .765
    shell.add(bar(new THREE.Vector3(x, .99, .6), new THREE.Vector3(x, 1.42, .1), .075, bodyPaint))
    shell.add(bar(new THREE.Vector3(x, .99, -1.58), new THREE.Vector3(x, 1.42, -.9), .085, bodyPaint))
    shell.add(bar(new THREE.Vector3(x, .98, -.38), new THREE.Vector3(x, 1.44, -.38), .07, trimMat))
    // Chrome beltline trim.
    const belt = new THREE.Mesh(new THREE.BoxGeometry(.025, .03, 2.4), chromeMat)
    belt.position.set(side * .855, 1.0, -.42)
    shell.add(belt)
  }

  // Dark wheel wells (wheels are added after the body bake so they can spin).
  for (const z of [-1.34, 1.34]) for (const side of [-1, 1]) {
    const well = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .3, 20), trimMat)
    well.rotation.z = Math.PI / 2
    well.position.set(side * .76, .36, z)
    shell.add(well)
  }

  // Dark lower trim, side skirts and diffusers.
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(.05, .11, 2.5), trimMat)
    skirt.position.set(side * .895, .38, 0)
    shell.add(skirt)
  }
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(1.5, .14, .1), trimMat)
  frontLip.position.set(0, .42, 2.16)
  shell.add(frontLip)
  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.42, .15, .1), trimMat)
  rearDiffuser.position.set(0, .42, -2.16)
  shell.add(rearDiffuser)
  // Front grille and intakes.
  const grille = new THREE.Mesh(new THREE.BoxGeometry(.72, .15, .06), trimMat)
  grille.position.set(0, .62, 2.2)
  shell.add(grille)
  for (const side of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(.34, .13, .06), trimMat)
    intake.position.set(side * .64, .56, 2.15)
    intake.rotation.y = side * .28
    shell.add(intake)
  }
  const grilleTrim = new THREE.Mesh(new THREE.BoxGeometry(.78, .03, .03), chromeMat)
  grilleTrim.position.set(0, .705, 2.215)
  shell.add(grilleTrim)

  // Slim glowing headlights, daytime strips and red tail lamps.
  for (const side of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(.46, .1, .1), vehicleLight)
    head.position.set(side * .58, .79, 2.08)
    head.rotation.y = side * .26
    shell.add(head)
    const drl = new THREE.Mesh(new THREE.BoxGeometry(.34, .035, .06), vehicleLight)
    drl.position.set(side * .6, .62, 2.19)
    drl.rotation.y = side * .26
    shell.add(drl)
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.52, .095, .07), vehicleTail)
    tail.position.set(side * .55, .86, -2.17)
    shell.add(tail)
    // Side mirrors with a dark mirror glass face.
    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(.09, .035, .07), trimMat)
    mirrorArm.position.set(side * .9, 1.0, .52)
    shell.add(mirrorArm)
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(.17, .09, .12), bodyPaint)
    mirror.position.set(side * 1.0, 1.03, .5)
    shell.add(mirror)
    const mirrorGlass = new THREE.Mesh(new THREE.BoxGeometry(.135, .065, .012), chromeMat)
    mirrorGlass.position.set(side * 1.0, 1.03, .438)
    shell.add(mirrorGlass)
    // Door handles.
    for (const z of [-.18, .42]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(.025, .028, .16), chromeMat)
      handle.position.set(side * .905, .88, z)
      shell.add(handle)
    }
    // Exhaust tips.
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .14, 12), chromeMat)
    exhaust.rotation.x = Math.PI / 2
    exhaust.position.set(side * .46, .33, -2.16)
    shell.add(exhaust)
  }
  // Full-width tail light bar.
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.06, .045, .04), vehicleTail)
  tailBar.position.set(0, .86, -2.19)
  shell.add(tailBar)
  // License plates, front and rear.
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(.46, .11, .02), plateMat)
  frontPlate.position.set(0, .48, 2.225)
  shell.add(frontPlate)
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(.46, .11, .02), plateMat)
  rearPlate.position.set(0, .62, -2.22)
  shell.add(rearPlate)
  // Boot lip spoiler.
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.42, .035, .16), bodyPaint)
  spoiler.position.set(0, 1.06, -1.94)
  shell.add(spoiler)
  // Resting wiper blades at the base of the windshield.
  for (const [x, length, turn] of [[-.4, .46, .1], [.36, .42, -.08]] as [number, number, number][]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(length, .016, .03), trimMat)
    wiper.position.set(x, 1.02, .54)
    wiper.rotation.y = turn
    shell.add(wiper)
  }
  // Roof antenna.
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(.009, .012, .46, 6), trimMat)
  antenna.position.set(0, 1.66, -1.18)
  antenna.rotation.x = -.28
  shell.add(antenna)

  // ── Cabin interior, visible through the glass and from the cockpit camera.
  const cabinPart = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, rx = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    mesh.position.set(x, y, z)
    if (rx) mesh.rotation.x = rx
    shell.add(mesh)
    return mesh
  }
  // Floor, centre console, gear lever and pedals.
  cabinPart(1.6, .06, 1.74, interiorTrimMat, 0, .53, -.36)
  cabinPart(.26, .26, 1.04, interiorTrimMat, 0, .68, -.2)
  const lever = new THREE.Mesh(new THREE.CylinderGeometry(.02, .026, .17, 8), interiorTrimMat)
  lever.position.set(0, .9, .02)
  lever.rotation.x = .18
  shell.add(lever)
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.036, 10, 8), leatherMat)
  knob.position.set(0, .985, .005)
  shell.add(knob)
  for (const [x, w] of [[-.48, .07], [-.38, .12], [-.28, .06]] as [number, number][]) {
    cabinPart(w, .02, .11, chromeMat, x, .63, .55, -.5)
  }
  // Dashboard, soft top pad, instrument cluster and centre touchscreen.
  cabinPart(1.44, .2, .36, interiorTrimMat, 0, .72, .42)
  cabinPart(1.4, .05, .44, interiorTrimMat, 0, .845, .42)
  // Dark cowl panel hides the painted firewall between the dashboard and windshield.
  cabinPart(1.52, .17, .12, interiorTrimMat, 0, .94, .5)
  cabinPart(.38, .16, .12, interiorTrimMat, -.4, .85, .33, -.3)
  cabinPart(.3, .1, .02, screenMat, -.42, .862, .262, -.35)
  cabinPart(.26, .15, .025, screenMat, 0, .82, .232, -.22)
  for (const x of [-.68, .68]) cabinPart(.16, .06, .02, interiorTrimMat, x, .81, .24)
  // Steering wheel (right-hand drive, like Indian roads) and column.
  const steering = new THREE.Group()
  steering.position.set(-.42, 1.0, .22)
  steering.rotation.x = -.36
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.15, .027, 10, 28), interiorTrimMat)
  steering.add(rim)
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(.052, .052, .05, 14), chromeMat)
  wheelHub.rotation.x = Math.PI / 2
  steering.add(wheelHub)
  for (const angle of [0, Math.PI * 2 / 3, Math.PI * 4 / 3]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(.03, .14, .025), chromeMat)
    spoke.position.set(Math.sin(angle) * .078, Math.cos(angle) * .078, 0)
    spoke.rotation.z = -angle
    steering.add(spoke)
  }
  shell.add(steering)
  const column = new THREE.Mesh(new THREE.CylinderGeometry(.032, .036, .24, 10), interiorTrimMat)
  column.position.set(-.42, .94, .32)
  column.rotation.x = Math.PI / 2 - .15
  shell.add(column)
  // Front seats with backrests and headrests.
  for (const x of [-.4, .4]) {
    cabinPart(.47, .13, .52, leatherMat, x, .79, -.16)
    cabinPart(.47, .6, .13, leatherMat, x, 1.06, -.46, -.14)
    cabinPart(.3, .28, .02, interiorTrimMat, x, 1.1, -.383, -.14)
    cabinPart(.25, .17, .11, interiorTrimMat, x, 1.3, -.565, -.1)
  }
  // Rear bench with two headrests and a parcel shelf.
  cabinPart(1.38, .13, .5, leatherMat, 0, .79, -1.08)
  cabinPart(1.38, .56, .13, leatherMat, 0, 1.05, -1.34, -.15)
  for (const x of [-.38, .38]) cabinPart(.25, .15, .1, interiorTrimMat, x, 1.28, -1.435, -.1)
  cabinPart(1.3, .03, .26, interiorTrimMat, 0, 1.0, -1.6)
  // Interior door cards and armrests.
  for (const side of [-1, 1]) {
    cabinPart(.05, .46, 1.42, interiorTrimMat, side * .745, .86, -.28)
    cabinPart(.09, .055, .46, leatherMat, side * .7, .87, -.2)
    cabinPart(.03, .045, .18, chromeMat, side * .715, .96, -.1)
  }
  // Headliner with sun visors and a rear-view mirror.
  cabinPart(1.42, .035, 1.62, headlinerMat, 0, 1.405, -.36)
  for (const side of [-1, 1]) cabinPart(.4, .035, .16, headlinerMat, side * .36, 1.378, .1)
  cabinPart(.22, .065, .035, interiorTrimMat, 0, 1.33, .02)
  cabinPart(.04, .08, .03, interiorTrimMat, 0, 1.38, .03)

  shell.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.receiveShadow = false })
  bakeStaticGroup(shell, { plainStandard: true })

  // Wheels stay outside the bake so they spin and the front pair steers.
  const wheels: THREE.Group[] = []
  const frontWheels: THREE.Group[] = []
  for (const z of [-1.34, 1.34]) for (const side of [-1, 1]) {
    const wheel = makeCarWheel(side * .87, z)
    car.add(wheel)
    wheels.push(wheel)
    if (z > 0) frontWheels.push(wheel)
  }
  car.userData.wheels = wheels
  car.userData.frontWheels = frontWheels
  car.userData.dynamic = true
  return car
}

/** Spin the wheels of a car built by buildCarMesh by the distance it travelled. */
export function spinCarWheels(car: THREE.Object3D, distance: number): void {
  const wheels = car.userData.wheels as THREE.Group[] | undefined
  if (!wheels) return
  const angle = distance / .35
  for (const wheel of wheels) wheel.rotation.x += angle
}

/** Turn the front wheels of a car built by buildCarMesh to show the steering angle. */
export function steerCarWheels(car: THREE.Object3D, angle: number): void {
  const front = car.userData.frontWheels as THREE.Group[] | undefined
  if (!front) return
  for (const wheel of front) wheel.rotation.y = angle
}


/** Delivery van with the supplier livery. Faces +z. */
export function buildVanMesh(): THREE.Group {
  const van = new THREE.Group()
  van.name = 'delivery-van'
  const cargo = extrudeProfile([
    [-2.0, .42], [1.9, .42], [2.35, .78], [2.3, 1.3], [1.5, 1.5], [.95, 2.25], [-1.95, 2.25],
  ], 2.1, .07, vanWhitePaint)
  cargo.position.y = .04
  van.add(cargo)
  const cabWindow = new THREE.Mesh(new THREE.BoxGeometry(1.84, .6, .08), vehicleGlass)
  cabWindow.position.set(0, 1.62, 2.06)
  cabWindow.rotation.x = -.32
  van.add(cabWindow)
  for (const side of [-1, 1]) {
    const sideWindow = new THREE.Mesh(new THREE.BoxGeometry(.05, .52, .92), vehicleGlass)
    sideWindow.position.set(side * 1.05, 1.6, 1.42)
    van.add(sideWindow)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(.03, .38, 3.1), vanGreenPaint)
    stripe.position.set(side * 1.08, 1.1, -.42)
    van.add(stripe)
  }
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.14, .26, .18), trimMat)
  bumper.position.set(0, .52, 2.3)
  van.add(bumper)
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.1, .24, .06), trimMat)
  grille.position.set(0, .96, 2.36)
  van.add(grille)
  for (const z of [-1.42, 1.55]) for (const side of [-1, 1]) {
    const well = new THREE.Mesh(new THREE.CylinderGeometry(.46, .46, .34, 18), trimMat)
    well.rotation.z = Math.PI / 2
    well.position.set(side * .95, .41, z)
    van.add(well)
    const wheel = makeCarWheel(side * 1.02, z)
    wheel.scale.setScalar(1.14)
    wheel.position.y = .4
    van.add(wheel)
  }
  for (const side of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(.4, .18, .08), vehicleLight)
    head.position.set(side * .7, .98, 2.34)
    van.add(head)
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.3, .2, .06), vehicleTail)
    tail.position.set(side * .82, 1.0, -2.03)
    van.add(tail)
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(.46, .12, .02), plateMat)
  plate.position.set(0, .68, 2.39)
  van.add(plate)
  van.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true })
  bakeStaticGroup(van, { plainStandard: true })
  van.userData.dynamic = true
  return van
}

export function randomCarColor(): string {
  return CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]
}
