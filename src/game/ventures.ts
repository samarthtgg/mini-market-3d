import * as THREE from 'three'
import { bakeStaticGroup } from './geometry-bake'

/**
 * Side ventures around the market: a customer parking lot on the right, a full petrol pump with
 * car wash, fuel storage tank and tanker refill on the left, and a covered loading dock for the
 * delivery vans. Everything is built from primitives and baked into a few draw calls.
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

export const PETROL = {
  cost: 6000, capacity: 1000, sellPrice: 96, costPerLitre: 68, washPrice: 150, attendantCost: 1200,
  centerX: -26, centerZ: 20.4, width: 18.4, depth: 10, minX: -35.2, maxX: -16.8, minZ: 15.4, maxZ: 25.4,
  servicePoints: [[-30.4, 19.4], [-21.6, 19.4]] as const,
  tankX: -33.5, tankZ: 18.4, tankerStopZ: 23.4,
} as const
export const SECURITY = { guardCost: 500, cctvCatchChance: 0.65 } as const
export const LAUNCH_EVENT = { amount: 10000, seconds: 600, key: 'marketday.petrol.launch.v1' } as const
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

export function paintFuelGauge(target: BoardTexture, litres: number, capacity: number, open: boolean): void {
  const percent = capacity > 0 ? Math.round(litres / capacity * 100) : 0
  paintBoard(target, '#101d24', [
    { text: 'FUEL STORAGE TANK', size: 36, color: '#ffd66b', y: 52 },
    { text: `${Math.round(litres)} L / ${capacity} L`, size: 62, color: litres > 0 ? '#8ef0a4' : '#ff8d7a', y: 132 },
    { text: `${percent}% FULL · ${open ? 'PUMP OPEN' : 'PUMP CLOSED'}`, size: 26, color: '#cfe7db', y: 184 },
  ])
}

export function paintPriceBoard(target: BoardTexture): void {
  paintBoard(target, '#b3261e', [
    { text: 'NAMASTE FUEL', size: 48, color: '#ffffff', y: 66 },
    { text: `PETROL  ₹${PETROL.sellPrice.toFixed(2)} / L`, size: 46, color: '#ffe8b0', y: 136 },
    { text: 'DIESEL  ₹89.00 / L', size: 38, color: '#ffe8b0', y: 190 },
    { text: `CAR WASH  ₹${PETROL.washPrice}`, size: 38, color: '#ffffff', y: 244 },
  ])
}

function addBayLines(group: THREE.Group, z: number, yawFacing: number): void {
  for (let column = 0; column < 6; column += 1) {
    const x = PARKING.bayX(column)
    for (const side of [-1, 1]) {
      const line = box(.11, .014, 4.5, '#efece2', .8)
      group.add(at(line, x + side * 1.14, .045, z))
    }
    const stop = box(2.2, .16, .22, '#d8d3c4', .86)
    group.add(at(stop, x, .08, z - yawFacing * 2.15))
  }
}

/** Right side of the market: paved customer parking lot with bays, carts, lamps and a live sign. */
export function buildParkingLot(): { group: THREE.Group; sign: BoardTexture } {
  const group = new THREE.Group()
  group.name = 'customer-parking-lot'
  const { centerX, centerZ, width, depth, maxX, minZ, maxZ, entryX } = PARKING
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ color: '#4c5257', roughness: .92 }))
  lot.rotation.x = -Math.PI / 2
  lot.position.set(centerX, .012, centerZ)
  lot.receiveShadow = true
  group.add(lot)
  const driveway = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.4), new THREE.MeshStandardMaterial({ color: '#494f54', roughness: .92 }))
  driveway.rotation.x = -Math.PI / 2
  driveway.position.set(entryX, .016, maxZ + .6)
  driveway.receiveShadow = true
  group.add(driveway)
  const curbMat = '#b4b5aa'
  group.add(at(box(.25, .2, depth, curbMat, .8), PARKING.minX, .1, centerZ))
  group.add(at(box(.25, .2, depth, curbMat, .8), maxX, .1, centerZ))
  group.add(at(box(width, .2, .25, curbMat, .8), centerX, .1, minZ))
  // Entry island with boom barrier.
  group.add(at(box(.9, .95, .9, '#e7d9b4', .8), entryX - 2.5, .48, maxZ - .5))
  const boom = box(3.6, .1, .1, '#e9c33f', .5, .2)
  boom.position.set(entryX - .9, 1.02, maxZ - .5)
  boom.rotation.y = .35
  group.add(boom)
  group.add(at(box(3.8, .05, .16, '#f2f0e6', .8), entryX, .05, maxZ - 1.35))
  group.add(at(box(width, .06, .12, '#e7c24b', .6), centerX, .03, PARKING.aisleZ - 2.15))
  addBayLines(group, PARKING.rowZ[0], -1)
  addBayLines(group, PARKING.rowZ[1], 1)
  // Lane arrow pointing into the lot.
  const arrow = new THREE.Shape()
  arrow.moveTo(-.35, -.7); arrow.lineTo(.35, -.7); arrow.lineTo(.35, .05); arrow.lineTo(.85, .05); arrow.lineTo(0, 1.05); arrow.lineTo(-.85, .05); arrow.lineTo(-.35, .05); arrow.closePath()
  const arrowMesh = new THREE.Mesh(new THREE.ShapeGeometry(arrow), surface('#efece2', .8))
  arrowMesh.rotation.x = -Math.PI / 2
  arrowMesh.position.set(entryX + 1.3, .028, maxZ - 2.2)
  group.add(arrowMesh)
  // Lamp posts (emissive only, no extra lights).
  for (const x of [PARKING.minX + 1, PARKING.maxX - 1]) {
    group.add(at(box(.14, 4.2, .14, '#3a4547', .5, .4), x, 2.1, PARKING.maxZ - .6))
    const lamp = box(.5, .16, .5, '#fff2c4', .4)
    ;(lamp.material as THREE.MeshStandardMaterial).emissive.set('#ffcf7a')
    ;(lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = .9
    group.add(at(lamp, x, 4.2, PARKING.maxZ - .6))
  }
  // Shopping cart return beside the store-side corner.
  for (let i = 0; i < 4; i += 1) {
    const cart = buildCartMesh()
    cart.position.set(PARKING.minX + 1.3 + i * .72, 0, PARKING.minZ + .75)
    cart.rotation.y = Math.PI / 2
    group.add(cart)
  }
  group.add(at(box(3.4, .5, .16, '#2e6f5e', .6), PARKING.minX + 2.5, .65, PARKING.minZ + 1.8))
  // Live capacity sign facing the market apron.
  const sign = board(512, 256)
  paintParkingSign(sign, PARKING_CAPACITY[0], PARKING_CAPACITY[0])
  const signBoard = signMesh(sign, 4.2, 2.1)
  signBoard.rotation.y = -Math.PI / 2
  signBoard.position.set(PARKING.minX - .12, 2.6, PARKING.maxZ - 1.4)
  group.add(signBoard)
  group.add(at(box(.16, 3.5, .16, '#3a4547', .5, .4), PARKING.minX - .05, 1.75, PARKING.maxZ - .35))
  group.add(at(box(.16, 3.5, .16, '#3a4547', .5, .4), PARKING.minX - .05, 1.75, PARKING.maxZ - 2.45))
  bakeStaticGroup(group, { plainStandard: true, skip: mesh => mesh.userData.dynamic === true || hasDynamicParent(mesh) })
  return { group, sign }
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

export type PetrolPumpBuild = {
  pump: THREE.Group
  lockedBoard: THREE.Group
  gauge: BoardTexture
  gaugeMesh: THREE.Mesh
  brushes: THREE.Mesh[]
  priceBoard: BoardTexture
}

/** Left side of the market: a full petrol pump with canopy, pumps, tank, car wash and kiosk. */
export function buildPetrolPump(): PetrolPumpBuild {
  const pump = new THREE.Group()
  pump.name = 'petrol-pump'
  const shell = new THREE.Group()
  const cx = PETROL.centerX, cz = PETROL.centerZ
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(PETROL.width, PETROL.depth), new THREE.MeshStandardMaterial({ color: '#585f63', roughness: .9 }))
  lot.rotation.x = -Math.PI / 2
  lot.position.set(cx, .014, cz)
  lot.receiveShadow = true
  shell.add(lot)
  const drive = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.5), new THREE.MeshStandardMaterial({ color: '#535a5e', roughness: .9 }))
  drive.rotation.x = -Math.PI / 2
  drive.position.set(cx, .018, PETROL.maxZ + .6)
  shell.add(drive)
  // Canopy on four pillars with red/white fascia.
  for (const x of [-31.2, -20.8]) for (const z of [17.1, 22.5]) shell.add(at(box(.34, 4.9, .34, '#e9e6dc', .55, .2), x, 2.45, z))
  shell.add(at(box(12.6, .36, 7.4, '#f4f1e8', .6, .1), cx, 5.06, 19.8))
  shell.add(at(box(12.7, .42, 7.5, '#c62d26', .5, .1), cx, 4.78, 19.8))
  shell.add(at(box(12.7, .42, .35, '#c62d26', .5, .1), cx, 4.78, 16.15))
  const canopyStripe = box(12.72, .12, 7.52, '#f7efd9', .6)
  shell.add(at(canopyStripe, cx, 4.62, 19.8))
  for (const x of [-31.2, -20.8]) for (const z of [17.1, 22.5]) shell.add(at(box(.58, .22, .58, '#8f9698', .7), x, .11, z))
  // Two fuel dispenser islands.
  for (const dispenserX of [-27.4, -24.6]) {
    shell.add(at(box(1.1, .24, 4.2, '#e3e0d5', .8), dispenserX, .12, 19.4))
    shell.add(at(box(.72, 1.75, .46, '#f2efe6', .45, .15), dispenserX, 1.12, 19.4))
    shell.add(at(box(.74, .42, .48, '#c62d26', .5, .1), dispenserX, 2.02, 19.4))
    const screen = box(.5, .3, .06, '#17362f', .3)
    ;(screen.material as THREE.MeshStandardMaterial).emissive.set('#1d8f74')
    ;(screen.material as THREE.MeshStandardMaterial).emissiveIntensity = .7
    shell.add(at(screen, dispenserX, 1.58, 19.64))
    for (const side of [-1, 1]) {
      const nozzleSide = box(.14, .5, .12, '#1f2528', .5, .3)
      shell.add(at(nozzleSide, dispenserX + side * .42, 1.2, 19.4))
      const hose = new THREE.Mesh(new THREE.TorusGeometry(.34, .035, 8, 18, Math.PI * 1.25), surface('#1f2528', .7))
      hose.position.set(dispenserX + side * .48, 1.0, 19.64)
      hose.rotation.y = Math.PI / 2
      hose.rotation.z = side * .4
      shell.add(hose)
      const nozzle = box(.1, .26, .09, '#d7b54b', .45, .4)
      shell.add(at(nozzle, dispenserX + side * .5, 1.42, 19.78))
    }
  }
  // Above-ground fuel storage tank behind the canopy with saddle stands and fill pipes.
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 4.4, 22), surface('#e8e4d8', .45, .25))
  tank.rotation.x = Math.PI / 2
  tank.position.set(PETROL.tankX, 1.05, PETROL.tankZ)
  tank.castShadow = true
  shell.add(tank)
  for (const z of [PETROL.tankZ - 1.4, PETROL.tankZ + 1.4]) {
    shell.add(at(box(2.0, .55, .32, '#7b8487', .7, .2), PETROL.tankX, .28, z))
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.04, .05, 6, 20), surface('#c62d26', .5))
    band.position.set(PETROL.tankX, 1.05, z)
    shell.add(band)
  }
  shell.add(at(box(.22, 1.0, .22, '#8b9497', .5, .4), PETROL.tankX, 2.1, PETROL.tankZ - 1.9))
  shell.add(at(box(.42, .16, .42, '#c62d26', .5, .2), PETROL.tankX, 2.65, PETROL.tankZ - 1.9))
  // Fuel kiosk with window counter, sign and roof.
  const kioskX = -19.5, kioskZ = 23.1
  shell.add(at(box(3.8, 2.9, 2.4, '#f0ead9', .8), kioskX, 1.45, kioskZ))
  shell.add(at(box(4.1, .22, 2.8, '#c62d26', .6, .1), kioskX, 3.0, kioskZ))
  shell.add(at(box(2.4, 1.1, .1, '#17362f', .25, .2), kioskX, 1.75, kioskZ - 1.23))
  shell.add(at(box(2.6, .18, .34, '#d9d4c4', .6), kioskX, 1.1, kioskZ - 1.36))
  const kioskSign = board(512, 128)
  paintBoard(kioskSign, '#8a1f1a', [
    { text: 'FUEL KIOSK', size: 46, color: '#ffffff', y: 58 },
    { text: 'PAY HERE · CAR WASH TOKENS · AIR & WATER', size: 22, color: '#ffe8b0', y: 102 },
  ])
  const kioskBoard = signMesh(kioskSign, 3.7, .92)
  kioskBoard.rotation.y = Math.PI
  kioskBoard.position.set(kioskX, 3.35, kioskZ - 1.25)
  shell.add(kioskBoard)
  shell.add(at(box(.16, 3.0, .16, '#3a4547', .5, .4), kioskX - 1.9, 1.5, kioskZ + 1.0))
  shell.add(at(box(.16, 3.0, .16, '#3a4547', .5, .4), kioskX + 1.9, 1.5, kioskZ + 1.0))
  // Car wash bay: steel gantry, brushes (dynamic), wet floor and sign.
  const washX = -19.1, washZ = 17.6
  for (const z of [16.2, 19.0]) {
    for (const x of [washX - 2.1, washX + 2.1]) shell.add(at(box(.24, 3.1, .24, '#2e7f8c', .5, .4), x, 1.55, z))
    shell.add(at(box(4.5, .28, .34, '#2e7f8c', .5, .4), washX, 3.1, z))
  }
  shell.add(at(box(4.3, .02, 3.2, '#3f6a72', .3, .1), washX, .03, washZ))
  const washSign = board(512, 128)
  paintBoard(washSign, '#0f5a6b', [
    { text: `CAR WASH · ₹${PETROL.washPrice}`, size: 48, color: '#ffffff', y: 58 },
    { text: 'FOAM · BRUSH · RINSE · DRY', size: 24, color: '#cfe7db', y: 102 },
  ])
  const washBoard = signMesh(washSign, 4.3, 1.0)
  washBoard.position.set(washX, 3.55, 16.05)
  shell.add(washBoard)
  // Air and water service point.
  shell.add(at(box(.7, 1.25, .5, '#e9c33f', .5), -17.8, .63, 23.8))
  shell.add(at(box(.5, .35, .1, '#263438', .4), -17.8, .95, 23.53))
  shell.add(at(box(.2, .2, .2, '#5b6769', .5, .4), -17.8, 1.36, 23.8))
  // Price totem near the road.
  shell.add(at(box(.28, 4.2, .28, '#3a4547', .5, .4), -33.2, 2.1, 24.7))
  const priceBoard = board(512, 300)
  paintPriceBoard(priceBoard)
  const priceMesh = signMesh(priceBoard, 3.3, 1.95)
  priceMesh.rotation.y = Math.PI / 2
  priceMesh.position.set(-33.02, 3.6, 24.7)
  shell.add(priceMesh)
  bakeStaticGroup(shell, { plainStandard: true, skip: mesh => mesh.userData.dynamic === true || hasDynamicParent(mesh) })
  pump.add(shell)
  // Dynamic parts added after baking.
  const brushes: THREE.Mesh[] = []
  for (const x of [washX - .95, washX + .95]) {
    const brush = new THREE.Mesh(new THREE.CylinderGeometry(.52, .52, 2.4, 14), new THREE.MeshStandardMaterial({ color: '#3b8fb0', roughness: .8 }))
    brush.position.set(x, 1.45, washZ)
    pump.add(brush)
    brushes.push(brush)
  }
  const gauge = board(512, 220)
  paintFuelGauge(gauge, 0, PETROL.capacity, true)
  const gaugeMesh = signMesh(gauge, 2.9, 1.25)
  gaugeMesh.rotation.y = Math.PI / 2
  gaugeMesh.position.set(-31.95, 2.1, 21.9)
  pump.add(gaugeMesh)
  pump.add(at(box(.2, 2.7, .2, '#3a4547', .5, .4), -32.12, 1.35, 21.9))
  pump.visible = false
  // "For sale" board shown until the pump is unlocked.
  const lockedBoard = new THREE.Group()
  lockedBoard.name = 'petrol-pump-for-sale'
  for (const x of [-19.2, -16.8]) lockedBoard.add(at(box(.18, 2.9, .18, '#3a4547', .5, .4), x, 1.45, 25.2))
  const saleBoard = board(512, 240)
  paintBoard(saleBoard, '#7a1d17', [
    { text: 'PETROL PUMP FOR SALE', size: 44, color: '#ffe8b0', y: 74 },
    { text: 'UNLOCK IN STORE OFFICE', size: 38, color: '#ffffff', y: 140 },
    { text: `₹${PETROL.cost.toLocaleString('en-IN')} · FUEL · CAR WASH · STAFF`, size: 26, color: '#ffd9b0', y: 200 },
  ])
  const saleMesh = signMesh(saleBoard, 3.6, 1.7)
  saleMesh.position.set(-18, 2.75, 25.33)
  lockedBoard.add(saleMesh)
  return { pump, lockedBoard, gauge, gaugeMesh, brushes, priceBoard }
}

// ─── Vehicles ────────────────────────────────────────────────────────────────

const paintCache = new Map<string, THREE.MeshStandardMaterial>()
const vehicleGlass = new THREE.MeshStandardMaterial({ color: '#263f4d', roughness: .25, metalness: .2 })
const vehicleDark = new THREE.MeshStandardMaterial({ color: '#1b1f22', roughness: .7 })
const vehicleLight = new THREE.MeshStandardMaterial({ color: '#fff2c2', roughness: .4 })
const vehicleTail = new THREE.MeshStandardMaterial({ color: '#d93a30', roughness: .4 })
function paint(color: string): THREE.MeshStandardMaterial {
  let value = paintCache.get(color)
  if (!value) { value = new THREE.MeshStandardMaterial({ color, roughness: .42, metalness: .25 }); paintCache.set(color, value) }
  return value
}
function wheel(radius: number, x: number, z: number): THREE.Mesh {
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, .24, 12), vehicleDark)
  tire.rotation.x = Math.PI / 2
  tire.position.set(x, radius, z)
  return tire
}

const CAR_COLORS = ['#c94f43', '#3f7fbf', '#e6b84d', '#58a36b', '#e8e3da', '#7a5ca8', '#d97b32', '#49545c', '#2f8a86']

/** Compact customer car, baked into one draw call. Faces +z. */
export function buildCarMesh(color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]): THREE.Group {
  const car = new THREE.Group()
  car.name = 'customer-car'
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.78, .62, 3.9), paint(color))
  body.position.y = .66
  car.add(body)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, .54, 2.0), paint(color))
  cabin.position.set(0, 1.2, -.15)
  car.add(cabin)
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.62, .38, 1.72), vehicleGlass)
  glass.position.set(0, 1.26, -.15)
  car.add(glass)
  for (const z of [-1.32, 1.32]) for (const x of [-.86, .86]) car.add(wheel(.34, x, z))
  for (const x of [-.58, .58]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(.34, .16, .08), vehicleLight)
    head.position.set(x, .74, 1.96)
    car.add(head)
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.34, .14, .08), vehicleTail)
    tail.position.set(x, .78, -1.96)
    car.add(tail)
  }
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.8, .2, .16), vehicleDark)
  bumper.position.set(0, .42, 1.95)
  car.add(bumper)
  car.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = false } })
  bakeStaticGroup(car, { plainStandard: true })
  car.userData.dynamic = true
  return car
}

/** Delivery van with the supplier livery. Faces +z. */
export function buildVanMesh(): THREE.Group {
  const van = new THREE.Group()
  van.name = 'delivery-van'
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.9, 3.4), paint('#f1ede1'))
  cargo.position.set(0, 1.35, -.55)
  van.add(cargo)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.35, 1.5), paint('#2f7d6b'))
  cab.position.set(0, 1.06, 1.65)
  van.add(cab)
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.86, .5, .2), vehicleGlass)
  glass.position.set(0, 1.42, 2.38)
  van.add(glass)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.12, .42, 3.42), paint('#2f7d6b'))
  stripe.position.set(0, 1.05, -.55)
  van.add(stripe)
  for (const z of [-1.5, 1.55]) for (const x of [-.98, .98]) van.add(wheel(.4, x, z))
  for (const x of [-.72, .72]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(.38, .18, .08), vehicleLight)
    head.position.set(x, .8, 2.42)
    van.add(head)
  }
  van.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = false } })
  bakeStaticGroup(van, { plainStandard: true })
  van.userData.dynamic = true
  return van
}

/** Fuel tanker truck that refills the pump storage tank. Faces +z. */
export function buildTankerMesh(): THREE.Group {
  const tanker = new THREE.Group()
  tanker.name = 'fuel-tanker'
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.0, 2.0), paint('#b3261e'))
  cab.position.set(0, 1.45, 2.5)
  tanker.add(cab)
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.16, .62, .18), vehicleGlass)
  glass.position.set(0, 2.0, 3.48)
  tanker.add(glass)
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 4.8, 18), paint('#e8e4d8'))
  drum.rotation.x = Math.PI / 2
  drum.position.set(0, 1.75, -1.1)
  tanker.add(drum)
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.07, 1.07, .5, 18), paint('#c62d26'))
  band.rotation.x = Math.PI / 2
  band.position.set(0, 1.75, -1.1)
  tanker.add(band)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, .32, 6.6), vehicleDark)
  chassis.position.set(0, .62, .2)
  tanker.add(chassis)
  for (const z of [-2.6, -.6, 2.35]) for (const x of [-1.02, 1.02]) tanker.add(wheel(.46, x, z))
  for (const x of [-.75, .75]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(.4, .2, .08), vehicleLight)
    head.position.set(x, .95, 3.52)
    tanker.add(head)
  }
  tanker.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = false } })
  bakeStaticGroup(tanker, { plainStandard: true })
  tanker.userData.dynamic = true
  return tanker
}

export function randomCarColor(): string {
  return CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]
}
