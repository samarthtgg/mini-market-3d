import * as THREE from 'three'
import { bakeStaticGroup } from './geometry-bake'

/**
 * Side ventures around the market: a customer parking lot on the right, a full petrol pump with
 * fuel lanes, car wash, air, oil and tyre service on the left, and a covered loading dock for
 * the delivery vans. Everything is built from primitives and baked into a few draw calls.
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

export type PumpOptionId = 'petrol' | 'diesel' | 'premium' | 'wash' | 'air' | 'oil' | 'tyre'
/** Fuel and service options a real petrol pump offers. Each can be switched ON or OFF on the service board. */
export const PUMP_OPTIONS: { id: PumpOptionId; name: string; price: number; note: string }[] = [
  { id: 'petrol', name: 'Petrol', price: 96, note: 'Regular petrol lane' },
  { id: 'diesel', name: 'Diesel', price: 89, note: 'Diesel fuel lane' },
  { id: 'premium', name: 'Premium petrol', price: 110, note: 'High-octane premium fuel' },
  { id: 'wash', name: 'Car wash', price: 150, note: 'Foam, brush, rinse and dry' },
  { id: 'air', name: 'Air & water', price: 40, note: 'Tyre air and water' },
  { id: 'oil', name: 'Oil top-up', price: 180, note: 'Engine oil top-up' },
  { id: 'tyre', name: 'Tyre service', price: 80, note: 'Tyre check and repair' },
]
export const PETROL = {
  cost: 6000, capacity: 1000, sellPrice: 96, costPerLitre: 68, washPrice: 150, attendantCost: 1200, startFuel: 120,
  centerX: -33.25, centerZ: 20, width: 33.5, depth: 10.8, minX: -50, maxX: -16.5, minZ: 14.6, maxZ: 25.4,
  entryX: -33.25, aisleZ: 22.9,
  servicePoints: [[-46.1, 19.4], [-41.6, 19.4], [-37.1, 19.4]] as const,
  fuelIslands: [-47.5, -43, -38.5] as const,
  washPoint: [-28.5, 18.6] as const,
  airPoint: [-20.5, 18.9] as const,
  tankX: -47.9, tankZ: 15.9, tankerX: -47.9, tankerStopZ: 22.4,
  boardX: -24.6, boardZ: 25.62,
} as const
/** Tyre rack stock: every tyre service uses one tyre. Buy more tyres in the store computer. */
export const TYRE = { start: 6, max: 40, pack: 5, cost: 300 } as const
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
  const { ctx, canvas } = target
  if (!ctx) return
  try {
    const w = canvas.width, h = canvas.height
    const bg = ctx.createLinearGradient(0, 0, 0, h)
    bg.addColorStop(0, '#12242c'); bg.addColorStop(1, '#07131a')
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
    const head = ctx.createLinearGradient(0, 0, w, 0)
    head.addColorStop(0, '#d1342b'); head.addColorStop(.6, '#a51f19'); head.addColorStop(1, '#7c1712')
    ctx.fillStyle = head; ctx.fillRect(0, 0, w, 78)
    ctx.fillStyle = '#ffe8b0'; ctx.fillRect(0, 72, w, 6)
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 46px system-ui'; ctx.fillText('NAMASTE FUEL', w / 2, 54, w - 24)
    const rows: [string, string][] = [
      ['PETROL', `₹${PETROL.sellPrice.toFixed(2)} / L`],
      ['PREMIUM', '₹110.00 / L'],
      ['DIESEL', '₹89.00 / L'],
      ['CAR WASH', `₹${PETROL.washPrice}`],
      ['AIR & WATER', '₹40'],
      ['OIL TOP-UP', '₹180'],
      ['TYRE SERVICE', '₹80'],
    ]
    const top = 92, rowH = (h - top - 30) / rows.length
    rows.forEach(([name, price], index) => {
      const y = top + index * rowH
      ctx.fillStyle = index % 2 ? '#0e1f27' : '#122831'; ctx.fillRect(14, y, w - 28, rowH - 4)
      ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff'; ctx.font = `bold ${Math.round(rowH * .42)}px system-ui`; ctx.fillText(name, 28, y + rowH * .62, w * .46)
      ctx.textAlign = 'right'; ctx.fillStyle = index < 3 ? '#ffe27a' : '#9fe6bd'; ctx.fillText(price, w - 28, y + rowH * .62, w * .42)
    })
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffd9a0'; ctx.font = 'bold 18px system-ui'; ctx.fillText('ALL FUEL · GENUINE QUALITY', w / 2, h - 10, w - 24)
    target.texture.needsUpdate = true
  } catch { /* test canvas stubs */ }
}

/** Live digital screen for one fuel dispenser. */
export function paintDispenserScreen(target: BoardTexture, fuel: string, litres: string, amount: string, active: boolean): void {
  paintBoard(target, active ? '#0b3b2e' : '#12211d', [
    { text: fuel, size: 34, color: '#ffe8b0', y: 42 },
    { text: litres, size: 56, color: active ? '#8ef0a4' : '#b9d8bf', y: 96 },
    { text: amount, size: 40, color: '#ffffff', y: 140 },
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
  sprayGroup: THREE.Group
  foamGroup: THREE.Group
  screens: BoardTexture[]
  priceBoard: BoardTexture
  serviceBoard: BoardTexture
  obstacles: { x: number; z: number; w: number; d: number }[]
}

/** Dynamic board outside the pump: shows every service ON or OFF so the player controls which cars come. */
export function paintServiceBoard(target: BoardTexture, disabled: ReadonlySet<string>, tyres = 0, tyreMax = TYRE.max): void {
  const { ctx, canvas } = target
  if (!ctx) return
  const w = canvas.width, h = canvas.height
  try {
    const bg = ctx.createLinearGradient(0, 0, 0, h)
    bg.addColorStop(0, '#0e222c'); bg.addColorStop(1, '#07131a')
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
    const rounded = (x: number, y: number, rw: number, rh: number, r: number, fill: string | CanvasGradient) => {
      ctx.beginPath()
      if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, rw, rh, r); else ctx.rect(x, y, rw, rh)
      ctx.fillStyle = fill; ctx.fill()
    }
    const header = Math.round(h * .17)
    const head = ctx.createLinearGradient(0, 0, w, 0)
    head.addColorStop(0, '#d1342b'); head.addColorStop(.55, '#a51f19'); head.addColorStop(1, '#74150f')
    ctx.fillStyle = head; ctx.fillRect(0, 0, w, header)
    ctx.fillStyle = '#ffe8b0'; ctx.fillRect(0, header - 6, w, 6)
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.font = `bold ${Math.round(header * .43)}px system-ui`
    ctx.fillText('SERVICE BOARD', w / 2, Math.round(header * .5), w - 24)
    ctx.fillStyle = '#ffdca6'; ctx.font = `bold ${Math.round(header * .19)}px system-ui`
    ctx.fillText('CAR ENTRY · FUEL & CAR WASH ON / OFF', w / 2, Math.round(header * .82), w - 24)
    const footer = Math.round(h * .075), top = header + Math.round(h * .022), bottom = h - footer - Math.round(h * .01), rowH = (bottom - top) / PUMP_OPTIONS.length
    PUMP_OPTIONS.forEach((option, index) => {
      const on = !disabled.has(option.id), y = top + index * rowH, pad = Math.round(rowH * .1), boxH = rowH - pad * 1.3, gap = Math.round(w * .022)
      rounded(gap, y + pad, w - gap * 2, boxH, Math.min(14, boxH * .26), on ? '#143640' : '#2c1c1b')
      rounded(gap, y + pad, Math.max(8, Math.round(w * .016)), boxH, 4, on ? '#38d47e' : '#e2564a')
      const nameSize = Math.round(boxH * .34), left = gap + Math.round(w * .045)
      ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff'; ctx.font = `bold ${nameSize}px system-ui`
      ctx.fillText(option.name.toUpperCase(), left, y + pad + boxH * .45, w * .48)
      const unit = option.id === 'wash' ? 'CAR WASH' : option.id === 'air' ? 'TYRE AIR & WATER' : option.id === 'oil' ? 'ENGINE OIL' : option.id === 'tyre' ? `${tyres}/${tyreMax} TYRES IN STOCK` : '/ LITRE'
      ctx.fillStyle = on ? '#9fe6bd' : '#ff9a8f'; ctx.font = `bold ${Math.round(boxH * .2)}px system-ui`
      ctx.fillText(`₹${option.price} · ${unit}`, left, y + pad + boxH * .82, w * .48)
      const pillW = Math.round(w * .25), pillH = Math.round(boxH * .64), px = w - gap - pillW - Math.round(w * .02), py = y + pad + (boxH - pillH) / 2
      const pill = ctx.createLinearGradient(0, py, 0, py + pillH)
      if (on) { pill.addColorStop(0, '#33d67f'); pill.addColorStop(1, '#0f8c4b') } else { pill.addColorStop(0, '#ec6156'); pill.addColorStop(1, '#a52a21') }
      rounded(px, py, pillW, pillH, pillH / 2, pill)
      ctx.fillStyle = on ? '#0b3b22' : '#4a0f0a'; ctx.beginPath(); ctx.arc(px + pillH * .44, py + pillH / 2, pillH * .12, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.font = `bold ${Math.round(pillH * .5)}px system-ui`
      ctx.fillText(on ? 'ON' : 'OFF', px + pillW * .56, py + pillH * .68)
    })
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffe8b0'; ctx.font = `bold ${Math.round(footer * .34)}px system-ui`
    ctx.fillText('PRESS E AT THE BOARD · CARS COME ONLY FOR SERVICES THAT ARE ON', w / 2, h - Math.round(footer * .28), w - 18)
    target.texture.needsUpdate = true
  } catch { /* test canvas stubs */ }
}

function asphaltTexture(): THREE.CanvasTexture | null {
  try {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d'); if (!ctx) return null
    ctx.fillStyle = '#3d4348'; ctx.fillRect(0, 0, 256, 256)
    let seed = 20260419
    const next = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    for (let i = 0; i < 5200; i += 1) {
      const x = Math.floor(next() * 256), y = Math.floor(next() * 256), v = next(), s = v > .9 ? 2 : 1
      ctx.fillStyle = v > .55 ? `rgba(255,255,255,${(.03 + next() * .07).toFixed(3)})` : `rgba(0,0,0,${(.05 + next() * .1).toFixed(3)})`
      ctx.fillRect(x, y, s, s)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    return texture
  } catch { return null }
}

function bristleTexture(): THREE.CanvasTexture | null {
  try {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64
    const ctx = canvas.getContext('2d'); if (!ctx) return null
    for (let x = 0; x < 64; x += 2) {
      const wave = Math.sin(x * .55) * .5 + .5
      ctx.fillStyle = `rgb(${Math.round(24 + wave * 40)},${Math.round(110 + wave * 60)},${Math.round(150 + wave * 70)})`
      ctx.fillRect(x, 0, 2, 64)
    }
    ctx.fillStyle = 'rgba(255,255,255,.35)'
    for (let y = 3; y < 64; y += 8) ctx.fillRect(0, y, 64, 2)
    const texture = new THREE.CanvasTexture(canvas)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  } catch { return null }
}

/** Left side of the market: a big, detailed petrol pump with fuel lanes, car wash, air, oil, tyre service, office and service board. */
export function buildPetrolPump(): PetrolPumpBuild {
  const pump = new THREE.Group()
  pump.name = 'petrol-pump'
  const shell = new THREE.Group()
  const obstacles: { x: number; z: number; w: number; d: number }[] = []
  const cx = PETROL.centerX, cz = PETROL.centerZ

  // Shared glossy materials keep the high-detail look while baking into a few draw calls.
  const gloss = (color: string, roughness = .26, metalness = .3) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: .85, clearcoatRoughness: .13 })
  const steel = (color = '#c7d0d4', roughness = .26, metalness = .9) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  const lit = (color: string, emissive: string, intensity = 1.4) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: .4 })
  const redPaint = gloss('#c0281f', .22, .32)
  const whitePaint = gloss('#f5f2e9', .3, .3)
  const creamPaint = gloss('#efe7d0', .38, .28)
  const tealPaint = gloss('#1f6f7e', .28, .34)
  const blueSteel = steel('#2d7c8c', .34, .55)
  const chrome = steel('#d6dcdf', .16, .95)
  const darkSteel = steel('#3a4549', .42, .65)
  const rubber = new THREE.MeshStandardMaterial({ color: '#1b2124', roughness: .82, metalness: .02 })
  const concrete = surface('#d3d1c6', .82)
  const wetFloor = new THREE.MeshPhysicalMaterial({ color: '#1d4b57', roughness: .14, metalness: .25, clearcoat: 1, clearcoatRoughness: .06 })
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#a9d6e3', roughness: .05, metalness: .1, transparent: true, opacity: .42, clearcoat: 1, clearcoatRoughness: .04, depthWrite: false })
  const lampLit = lit('#fff8e4', '#ffe9b2', 1.7)
  const stripLit = lit('#e9fbff', '#8fe4ff', 1.2)
  const warmLit = lit('#ffd28a', '#ffb347', 1.3)

  const part = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true
    shell.add(mesh)
    return mesh
  }
  const rod = (rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, segments = 14): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), material)
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true
    shell.add(mesh)
    return mesh
  }

  // ── Forecourt ground: textured asphalt, lane markings, arrows and curbs.
  const asphalt = asphaltTexture()
  if (asphalt) asphalt.repeat.set(7, 2.3)
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(PETROL.width, PETROL.depth), new THREE.MeshStandardMaterial({ color: asphalt ? '#ffffff' : '#3e454a', map: asphalt ?? undefined, roughness: .8, metalness: .06 }))
  lot.rotation.x = -Math.PI / 2
  lot.position.set(cx, .014, cz)
  lot.receiveShadow = true
  shell.add(lot)
  const drive = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.4), new THREE.MeshStandardMaterial({ color: asphalt ? '#e9edf0' : '#3a4045', map: asphalt ?? undefined, roughness: .8, metalness: .06 }))
  drive.rotation.x = -Math.PI / 2
  drive.position.set(PETROL.entryX, .018, PETROL.maxZ + .9)
  drive.receiveShadow = true
  shell.add(drive)
  const whiteMark = surface('#f2efe4', .72)
  const yellowMark = surface('#e9c33f', .68)
  const paintLine = (w: number, d: number, x: number, z: number, material: THREE.Material = whiteMark, y = .028) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, .012, d), material)
    strip.position.set(x, y, z); strip.receiveShadow = true
    shell.add(strip)
  }
  for (let i = 0; i < 3; i += 1) {
    const lx = PETROL.servicePoints[i][0]
    paintLine(.12, 4.0, lx - .98, 19.4)
    paintLine(.12, 4.0, lx + .98, 19.4)
    paintLine(2.08, .14, lx, 21.5)
    paintLine(2.08, .14, lx, 17.3)
  }
  paintLine(PETROL.width - 1.4, .16, cx, PETROL.aisleZ - .82, yellowMark)
  paintLine(PETROL.width - 1.4, .1, cx, PETROL.aisleZ - 1.02, whiteMark)
  // Arrows: entry from the road and lane arrows under the canopy.
  const arrowShape = new THREE.Shape()
  arrowShape.moveTo(-.32, -.8); arrowShape.lineTo(.32, -.8); arrowShape.lineTo(.32, 0); arrowShape.lineTo(.8, 0); arrowShape.lineTo(0, 1.05); arrowShape.lineTo(-.8, 0); arrowShape.lineTo(-.32, 0); arrowShape.closePath()
  const arrowGeometry = new THREE.ShapeGeometry(arrowShape)
  const arrow = (x: number, z: number, yaw: number, material: THREE.Material = whiteMark, scale = 1) => {
    const mesh = new THREE.Mesh(arrowGeometry, material)
    mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = yaw; mesh.position.set(x, .034, z); mesh.scale.setScalar(scale)
    shell.add(mesh)
  }
  arrow(PETROL.entryX - 1.6, 25.1, 0)
  arrow(PETROL.entryX + 1.6, 25.1, Math.PI, yellowMark)
  arrow(-34.6, 22.35, -Math.PI / 2)
  // Curbs with a yellow safety edge.
  part(.26, .22, PETROL.depth, concrete, PETROL.minX, .11, cz)
  part(.26, .22, PETROL.depth, concrete, PETROL.maxX, .11, cz)
  part(PETROL.width, .22, .26, concrete, cx, .11, PETROL.maxZ)
  paintLine(PETROL.width - .6, .07, cx, PETROL.maxZ - .14, yellowMark, .235)
  for (const x of [-49.4, -36.5, -30.0, -23.2, -17.2]) {
    rod(.08, .09, .78, yellowMark, x, .39, PETROL.maxZ - .3, 10)
    rod(.085, .085, .12, rubber, x, .62, PETROL.maxZ - .3, 10)
  }

  // ── Big canopy: deep red fascia, white trims, lit roof edge and recessed ceiling lamps.
  const canopyX = -41.8, canopyZ = 19.3, canopyW = 15.6, canopyD = 8.0
  const pillarH = 5.0
  const pillarSpots: [number, number][] = [[-49.1, 15.75], [-49.1, 22.85], [-34.5, 15.75], [-34.5, 22.85]]
  for (const [x, z] of pillarSpots) {
    part(.48, pillarH, .48, whitePaint, x, pillarH / 2, z)
    part(.62, .34, .62, concrete, x, .17, z)
    part(.54, .5, .54, redPaint, x, .86, z)
    part(.54, .1, .54, redPaint, x, 4.55, z)
    const inner = x < canopyX ? 1 : -1
    part(.06, 2.1, .06, stripLit, x + inner * .27, 2.6, z)
    obstacles.push({ x, z, w: .62, d: .62 })
  }
  // Ceiling slab and low beams.
  part(canopyW, .14, canopyD, whitePaint, canopyX, 5.06, canopyZ)
  for (const dx of [-6.6, -2.2, 2.2, 6.6]) part(.2, .2, canopyD - .3, darkSteel, canopyX + dx, 4.94, canopyZ)
  // Ceiling downlights.
  for (const x of [-48.3, -45.4, -41.8, -38.2, -35.3]) for (const z of [16.8, 19.3, 21.8]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(.6, .06, .6), lampLit)
    lamp.position.set(x, 4.97, z); shell.add(lamp)
  }
  // Red fascia band with white trims and a steel roof cap.
  part(canopyW + .62, 1.28, canopyD + .62, redPaint, canopyX, 5.66, canopyZ)
  part(canopyW + .72, .12, canopyD + .72, whitePaint, canopyX, 5.05, canopyZ)
  part(canopyW + .72, .12, canopyD + .72, whitePaint, canopyX, 6.27, canopyZ)
  part(canopyW + .1, .14, canopyD + .1, darkSteel, canopyX, 6.4, canopyZ)
  part(canopyW - .4, .06, .1, lampLit, canopyX, 6.2, canopyZ + canopyD / 2 + .32)
  part(canopyW - .4, .06, .1, lampLit, canopyX, 6.2, canopyZ - canopyD / 2 - .32)
  // Warm working lights under the canopy (real lights, no shadows).
  for (const x of [-46.2, -37.6]) {
    const light = new THREE.PointLight('#ffe3b0', 11, 14, 1.7)
    light.position.set(x, 4.55, 19.4)
    pump.add(light)
  }

  // ── Fuel islands: concrete plinths, glossy dispensers, screens, nozzles, hoses and hanging number signs.
  const miniSign = board(256, 64)
  paintBoard(miniSign, '#b3261e', [{ text: 'NAMASTE FUEL', size: 32, color: '#ffffff', y: 44 }])
  const miniSignMat = new THREE.MeshBasicMaterial({ map: miniSign.texture, side: THREE.DoubleSide })
  for (let i = 0; i < 3; i += 1) {
    const ix = PETROL.fuelIslands[i], iz = 19.4
    part(1.24, .32, 4.4, concrete, ix, .16, iz)
    part(1.3, .07, 4.46, yellowMark, ix, .335, iz)
    for (const dz of [-2.1, 2.1]) {
      rod(.1, .11, .86, yellowMark, ix, .74, iz + dz, 10)
      rod(.105, .105, .14, rubber, ix, .84, iz + dz, 10)
      rod(.105, .105, .14, rubber, ix, 1.0, iz + dz, 10)
    }
    // Dispenser body.
    part(.9, .16, 1.56, concrete, ix, .42, iz)
    part(.74, 1.9, 1.26, whitePaint, ix, 1.4, iz)
    part(.76, .38, 1.28, redPaint, ix, .62, iz)
    part(.78, .56, 1.3, redPaint, ix, 2.62, iz)
    part(.82, .12, 1.34, whitePaint, ix, 2.94, iz)
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 10), lit('#ff6a5c', '#ff2e20', 1.8))
    beacon.position.set(ix, 3.05, iz + .42); shell.add(beacon)
    const beaconBack = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 10), lit('#6fe6a4', '#22d47c', 1.8))
    beaconBack.position.set(ix, 3.05, iz - .42); shell.add(beaconBack)
    for (const side of [-1, 1]) {
      // Mini brand strip on the red head.
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(.62, .16), miniSignMat)
      strip.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2
      strip.position.set(ix + side * .402, 2.6, iz); shell.add(strip)
      // Dark screen housing and keypad.
      part(.05, .94, 1.0, darkSteel, ix + side * .372, 1.72, iz)
      part(.06, .32, .44, rubber, ix + side * .375, 1.06, iz + .16)
      part(.02, .08, .2, lit('#8ef0a4', '#35e08a', 1.1), ix + side * .407, 1.12, iz + .16)
      part(.02, .05, .1, warmLit, ix + side * .407, 1.02, iz - .26)
      // Nozzles, holsters and hose loops on both lanes.
      for (const nz of [-.36, .36]) {
        part(.13, .3, .16, rubber, ix + side * .44, 1.42, iz + nz * 1.05)
        const hose = new THREE.Mesh(new THREE.TorusGeometry(.27, .04, 8, 18, Math.PI * 1.35), rubber)
        hose.position.set(ix + side * .46, 1.02, iz + nz * .8)
        hose.rotation.y = Math.PI / 2; hose.rotation.z = side * .25; hose.castShadow = true
        shell.add(hose)
        const nozzle = part(.11, .34, .11, nz < 0 ? gloss('#2f9a5c', .4, .3) : rubber, ix + side * .46, 1.62, iz + nz * .8)
        void nozzle
      }
    }
    // Hanging pump number board with cables.
    for (const dx of [-1.05, 1.05]) part(.07, .86, .07, darkSteel, ix + dx, 4.56, iz)
    const num = board(512, 160)
    paintBoard(num, '#0e3d33', [
      { text: `FUEL ${i + 1}`, size: 70, color: '#ffe8b0', y: 78 },
      { text: `PETROL ₹${PETROL.sellPrice} · PREMIUM ₹110 · DIESEL ₹89`, size: 30, color: '#cfe7db', y: 134 },
    ])
    const numMesh = signMesh(num, 2.9, .9)
    numMesh.position.set(ix, 3.82, iz)
    shell.add(numMesh)
    part(3.0, .08, .1, darkSteel, ix, 4.29, iz)
    obstacles.push({ x: ix, z: iz, w: 1.32, d: 2.3 })
  }

  // Fuel pipes from the storage tank to the islands.
  part(8.2, .08, .08, chrome, -42.9, .075, 16.55)
  for (const ix of PETROL.fuelIslands) part(.08, .08, .72, chrome, ix, .075, 17.0)

  // ── Above-ground storage tank in a concrete bund with ladder, vents and hazard sign.
  const tankX = PETROL.tankX, tankZ = PETROL.tankZ
  part(3.9, .5, .2, concrete, tankX, .25, tankZ + 1.1)
  part(3.9, .5, .2, concrete, tankX, .25, tankZ - 1.1)
  part(.2, .5, 2.4, concrete, tankX - 1.85, .25, tankZ)
  part(.2, .5, 2.4, concrete, tankX + 1.85, .25, tankZ)
  for (const dx of [-.9, .9]) part(1.4, .34, 1.5, concrete, tankX + dx, .17, tankZ)
  const tankBody = new THREE.Mesh(new THREE.CylinderGeometry(.92, .92, 3.1, 28), whitePaint)
  tankBody.rotation.z = Math.PI / 2; tankBody.position.set(tankX, 1.32, tankZ); tankBody.castShadow = true; tankBody.receiveShadow = true
  shell.add(tankBody)
  for (const dx of [-.95, .95]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(.95, .95, .16, 28), redPaint)
    band.rotation.z = Math.PI / 2; band.position.set(tankX + dx, 1.32, tankZ); band.castShadow = true
    shell.add(band)
  }
  for (const dx of [-.35, .35]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.15, .18, .22, 12), darkSteel)
    cap.position.set(tankX + dx, 2.38, tankZ); shell.add(cap)
  }
  for (const dx of [-1.5, -1.25]) part(.06, 2.0, .06, chrome, tankX + dx, 1.6, tankZ + .74)
  for (let r = 0; r < 6; r += 1) part(.3, .045, .045, chrome, tankX - 1.375, .78 + r * .3, tankZ + .74)
  part(.16, 1.0, .16, chrome, tankX + 1.7, .6, tankZ)
  const hazard = board(256, 128)
  paintBoard(hazard, '#f1c232', [
    { text: 'FLAMMABLE', size: 38, color: '#7a1d17', y: 56 },
    { text: 'PETROL · 500 L / 1000 L', size: 22, color: '#402f06', y: 98 },
  ])
  const hazardMesh = signMesh(hazard, 1.35, .68)
  hazardMesh.position.set(tankX + .4, 1.44, tankZ + .95)
  shell.add(hazardMesh)
  obstacles.push({ x: tankX, z: tankZ, w: 3.3, d: 2.0 })

  // ── Automatic car wash tunnel: wet glossy bay, machine rooms, gantry, brushes, spray and signs.
  const [washX, washZ] = PETROL.washPoint
  const wetPad = new THREE.Mesh(new THREE.BoxGeometry(7.0, .05, 5.9), wetFloor)
  wetPad.position.set(washX, .03, 18.5); wetPad.receiveShadow = true
  shell.add(wetPad)
  paintLine(5.2, .12, washX, 21.15)
  paintLine(5.2, .12, washX, 15.95)
  for (const dx of [-1.45, 1.45]) {
    const water = new THREE.Mesh(new THREE.BoxGeometry(.08, .02, 4.4), lit('#8fe9ff', '#4fd7ff', 1.1))
    water.position.set(washX + dx, .062, 18.5); shell.add(water)
  }
  for (const z of [16.4, 18.5, 20.6]) part(4.4, .025, .18, darkSteel, washX, .058, z)
  // Machine rooms left and right of the wash lane.
  for (const dx of [-2.75, 2.75]) {
    const mx = washX + dx
    part(.72, .26, 2.5, concrete, mx, .13, 18.6)
    part(.66, 2.3, 2.4, tealPaint, mx, 1.4, 18.6)
    part(.74, .16, 2.5, whitePaint, mx, 2.62, 18.6)
    for (const vz of [17.8, 18.6, 19.4]) part(.05, .42, .55, darkSteel, mx + (dx < 0 ? .33 : -.33), 1.75, vz)
    const panel = new THREE.Mesh(new THREE.BoxGeometry(.05, .34, .5), lit('#d8f6ff', '#7bdcff', 1.1))
    panel.position.set(mx + (dx < 0 ? .35 : -.35), 1.08, 18.2); shell.add(panel)
    obstacles.push({ x: mx, z: 18.6, w: .84, d: 2.56 })
  }
  // Steel gantry posts and roof.
  for (const z of [15.9, 21.3]) {
    for (const x of [washX - 2.2, washX + 2.2]) {
      part(.28, 3.5, .28, blueSteel, x, 1.75, z)
      part(.44, .22, .44, concrete, x, .11, z)
      part(.06, 2.5, .06, stripLit, x + (x < washX ? .17 : -.17), 2.15, z)
      obstacles.push({ x, z, w: .36, d: .36 })
    }
    part(4.8, .3, .32, blueSteel, washX, 3.48, z)
  }
  for (const x of [washX - 2.2, washX + 2.2]) part(.26, .26, 5.7, blueSteel, x, 3.48, 18.6)
  part(4.4, .1, 5.2, glassMat, washX, 3.66, 18.6)
  // Lit car wash header sign facing the entry lane.
  const washSign = board(1024, 160)
  paintBoard(washSign, '#0d5768', [
    { text: `AUTOMATIC CAR WASH · ₹${PETROL.washPrice}`, size: 62, color: '#ffffff', y: 72 },
    { text: 'FOAM · HIGH-PRESSURE BRUSH · RINSE · DRY', size: 32, color: '#cfe7db', y: 128 },
  ])
  const washBoard = signMesh(washSign, 4.9, .78)
  washBoard.position.set(washX, 4.06, 21.6)
  shell.add(washBoard)
  part(5.1, .92, .26, tealPaint, washX, 4.06, 21.44)
  part(5.0, .07, .08, stripLit, washX, 3.63, 21.6)
  part(5.0, .07, .08, stripLit, washX, 4.5, 21.6)

  // ── Service bay: air & water machine, oil rack and tyre rack.
  const [airX, airZ] = PETROL.airPoint
  void airX
  // Air & water cabinet with gauge and hose reel.
  part(1.0, .22, .7, concrete, -17.8, .11, airZ)
  part(.82, 1.5, .56, gloss('#e9c33f', .32, .3), -17.8, .98, airZ)
  part(.86, .12, .6, darkSteel, -17.8, 1.78, airZ)
  part(.5, .3, .06, rubber, -17.8, 1.28, airZ - .3)
  const gaugeRing = new THREE.Mesh(new THREE.TorusGeometry(.15, .035, 8, 20), chrome)
  gaugeRing.position.set(-17.8, 1.48, airZ - .32); shell.add(gaugeRing)
  const gaugeFace = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, .03, 20), lit('#fff8e4', '#ffe9b2', .8))
  gaugeFace.rotation.x = Math.PI / 2; gaugeFace.position.set(-17.8, 1.48, airZ - .33); shell.add(gaugeFace)
  const airReel = new THREE.Mesh(new THREE.TorusGeometry(.2, .055, 8, 20), rubber)
  airReel.position.set(-17.36, 1.0, airZ); airReel.rotation.y = Math.PI / 2; shell.add(airReel)
  const airSign = board(256, 96)
  paintBoard(airSign, '#173d44', [
    { text: 'AIR & WATER', size: 32, color: '#ffffff', y: 40 },
    { text: '₹40 · TYRE AIR', size: 22, color: '#ffe8b0', y: 76 },
  ])
  const airBoard = signMesh(airSign, 1.75, .66)
  airBoard.position.set(-17.8, 2.2, airZ - .32)
  shell.add(airBoard)
  part(.14, 1.1, .14, darkSteel, -17.8, 1.95, airZ - .2)
  obstacles.push({ x: -17.8, z: airZ, w: 1.1, d: .8 })
  // Oil top-up rack with coloured oil bottles.
  part(1.4, .2, .68, concrete, -22.6, .1, 16.0)
  part(1.34, 1.72, .12, darkSteel, -22.6, .98, 15.7)
  for (const side of [-1, 1]) part(.1, 1.72, .62, darkSteel, -22.6 + side * .64, .98, 16.0)
  for (const shelfY of [.32, .86, 1.4]) {
    part(1.28, .06, .56, whitePaint, -22.6, shelfY, 16.0)
    for (let b = 0; b < 4; b += 1) {
      const tint = ['#d9a531', '#c94f43', '#3f7fbf', '#4f9b66'][(b + Math.round(shelfY * 10)) % 4]
      rod(.085, .1, .34, gloss(tint, .3, .2), -23.08 + b * .32, shelfY + .2, 16.0, 12)
      rod(.045, .06, .1, rubber, -23.08 + b * .32, shelfY + .42, 16.0, 10)
    }
  }
  const oilSign = board(256, 96)
  paintBoard(oilSign, '#204047', [
    { text: 'OIL TOP-UP', size: 34, color: '#ffffff', y: 40 },
    { text: '₹180 · ENGINE OIL', size: 22, color: '#ffe8b0', y: 76 },
  ])
  const oilBoard = signMesh(oilSign, 1.75, .66)
  oilBoard.position.set(-22.6, 2.15, 15.66)
  shell.add(oilBoard)
  part(.14, .5, .14, darkSteel, -23.5, 1.85, 15.9); part(.14, .5, .14, darkSteel, -21.7, 1.85, 15.9)
  obstacles.push({ x: -22.6, z: 16.0, w: 1.5, d: .8 })
  // Tyre rack with a stack of tyres.
  part(1.1, .18, .8, concrete, -17.8, .09, 16.2)
  for (const side of [-1, 1]) part(.1, 1.5, .1, darkSteel, -17.8 + side * .46, .75, 16.2)
  for (let i = 0; i < 5; i += 1) {
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(.34, .16, 10, 20), rubber)
    tyre.position.set(-17.8, .2 + i * .28, 16.2); tyre.rotation.x = Math.PI / 2; tyre.castShadow = true
    shell.add(tyre)
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .06, 16), chrome)
    hub.position.set(-17.8, .2 + i * .28, 16.2); shell.add(hub)
  }
  const tyreSign = board(256, 96)
  paintBoard(tyreSign, '#3a2b2b', [
    { text: 'TYRE SERVICE', size: 32, color: '#ffffff', y: 40 },
    { text: '₹80 · CHECK & FIX', size: 22, color: '#ffe8b0', y: 76 },
  ])
  const tyreBoard = signMesh(tyreSign, 1.75, .66)
  tyreBoard.position.set(-17.8, 2.05, 16.5)
  shell.add(tyreBoard)
  part(.14, 1.0, .14, darkSteel, -17.8, 1.5, 16.6)
  obstacles.push({ x: -17.8, z: 16.2, w: 1.2, d: .9 })

  // ── Payment office: a real little building with a lit counter window, glass door and roof sign.
  const kioskX = -18.6, kioskZ = 24.05
  part(3.4, .26, 2.1, concrete, kioskX, .13, kioskZ)
  part(3.2, 2.4, 1.9, whitePaint, kioskX, 1.46, kioskZ)
  part(3.42, .66, 2.12, redPaint, kioskX, 2.86, kioskZ)
  part(3.72, .16, 2.42, darkSteel, kioskX, 3.26, kioskZ)
  part(1.1, .32, .7, concrete, kioskX + .8, 3.5, kioskZ)
  // Lit window scene painted on a canvas.
  const windowScene = board(256, 128)
  try {
    const c = windowScene.ctx
    const warm = c.createLinearGradient(0, 0, 0, 128)
    warm.addColorStop(0, '#f0c98a'); warm.addColorStop(.55, '#b9844e'); warm.addColorStop(1, '#3a2a1e')
    c.fillStyle = warm; c.fillRect(0, 0, 256, 128)
    c.fillStyle = '#213640'; c.fillRect(0, 0, 256, 22)
    c.fillStyle = '#fff0c4'; c.font = 'bold 15px system-ui'; c.textAlign = 'center'; c.fillText('BILL · PAY HERE', 128, 16)
    for (let i = 0; i < 5; i += 1) { c.fillStyle = ['#c94f43', '#3f7fbf', '#e6b84d', '#58a36b', '#e8e3da'][i]; c.fillRect(18 + i * 34, 34, 24, 40) }
    c.fillStyle = '#6f4d2f'; c.fillRect(0, 86, 256, 42)
    c.fillStyle = '#e8d9b8'; c.fillRect(0, 84, 256, 8)
    c.fillStyle = '#203038'; c.beginPath(); c.arc(190, 66, 20, 0, Math.PI * 2); c.fill(); c.fillRect(166, 86, 48, 34)
    c.fillStyle = '#c8553f'; c.fillRect(170, 92, 40, 10)
    windowScene.texture.needsUpdate = true
  } catch { /* test canvas stubs */ }
  const windowPlane = signMesh(windowScene, 1.9, .95)
  windowPlane.position.set(kioskX - .3, 1.78, kioskZ + .955)
  shell.add(windowPlane)
  const frontGlass = part(1.9, .95, .05, glassMat, kioskX - .3, 1.78, kioskZ + .975)
  void frontGlass
  part(2.04, .08, .1, darkSteel, kioskX - .3, 2.3, kioskZ + .99)
  part(2.04, .1, .34, creamPaint, kioskX - .3, 1.24, kioskZ + 1.08)
  part(2.04, .08, .1, darkSteel, kioskX - .3, 1.26, kioskZ + .99)
  for (const sx of [-1.3, .7]) part(.08, .95, .1, darkSteel, kioskX + sx, 1.78, kioskZ + .99)
  // Glass door on the store side.
  const doorPanel = signMesh(windowScene, .78, 1.95)
  doorPanel.rotation.y = Math.PI / 2
  doorPanel.position.set(kioskX + 1.605, 1.12, kioskZ + .2)
  shell.add(doorPanel)
  part(.04, 1.95, .78, glassMat, kioskX + 1.62, 1.12, kioskZ + .2)
  part(.08, 2.1, .1, darkSteel, kioskX + 1.64, 1.1, kioskZ - .25)
  part(.08, 2.1, .1, darkSteel, kioskX + 1.64, 1.1, kioskZ + .65)
  part(.08, .08, 1.0, darkSteel, kioskX + 1.64, 2.13, kioskZ + .2)
  part(.06, .4, .06, chrome, kioskX + 1.66, 1.1, kioskZ + .5)
  const kioskSign = board(512, 128)
  paintBoard(kioskSign, '#8a1f1a', [
    { text: 'NAMASTE FUEL · OFFICE', size: 44, color: '#ffffff', y: 54 },
    { text: 'PAY HERE · CAR WASH · AIR · OIL · TYRE', size: 22, color: '#ffe8b0', y: 98 },
  ])
  const kioskBoard = signMesh(kioskSign, 2.9, .72)
  kioskBoard.position.set(kioskX, 2.86, kioskZ + 1.075)
  shell.add(kioskBoard)
  part(2.4, .05, .08, stripLit, kioskX, 2.47, kioskZ + 1.08)
  obstacles.push({ x: kioskX, z: kioskZ, w: 3.5, d: 2.2 })

  // ── Brand boards on the canopy edges.
  const makeBrandWide = () => {
    const brand = board(1024, 112)
    try {
      const c = brand.ctx
      const g = c.createLinearGradient(0, 0, 1024, 0)
      g.addColorStop(0, '#d1342b'); g.addColorStop(.5, '#b3261e'); g.addColorStop(1, '#7c1712')
      c.fillStyle = g; c.fillRect(0, 0, 1024, 112)
      c.fillStyle = '#ffe8b0'; c.fillRect(0, 106, 1024, 6)
      c.textAlign = 'center'; c.fillStyle = '#ffffff'; c.font = 'bold 70px system-ui'; c.fillText('NAMASTE FUEL', 372, 84)
      c.fillStyle = '#ffe8b0'; c.font = 'bold 30px system-ui'; c.textAlign = 'left'
      c.fillText('PETROL · PREMIUM · DIESEL', 706, 48, 300)
      c.fillText('CAR WASH · AIR · OIL · TYRE', 706, 88, 300)
      brand.texture.needsUpdate = true
    } catch { /* test canvas stubs */ }
    return brand
  }
  const makeBrandShort = () => {
    const brand = board(512, 112)
    try {
      const c = brand.ctx
      const g = c.createLinearGradient(0, 0, 512, 0)
      g.addColorStop(0, '#d1342b'); g.addColorStop(1, '#8a1f1a')
      c.fillStyle = g; c.fillRect(0, 0, 512, 112)
      c.fillStyle = '#ffe8b0'; c.fillRect(0, 106, 512, 6)
      c.textAlign = 'center'; c.fillStyle = '#ffffff'; c.font = 'bold 58px system-ui'; c.fillText('NAMASTE FUEL', 256, 78, 480)
      brand.texture.needsUpdate = true
    } catch { /* test canvas stubs */ }
    return brand
  }
  const wideBrandMat = new THREE.MeshBasicMaterial({ map: makeBrandWide().texture })
  const shortBrandMat = new THREE.MeshBasicMaterial({ map: makeBrandShort().texture })
  const brandFront = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 1.0), wideBrandMat)
  brandFront.userData.dynamic = true
  brandFront.position.set(canopyX, 5.66, canopyZ + canopyD / 2 + .34)
  shell.add(brandFront)
  const brandBack = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 1.0), wideBrandMat)
  brandBack.userData.dynamic = true
  brandBack.rotation.y = Math.PI
  brandBack.position.set(canopyX, 5.66, canopyZ - canopyD / 2 - .34)
  shell.add(brandBack)
  for (const side of [-1, 1]) {
    const sideBrand = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.0), shortBrandMat)
    sideBrand.userData.dynamic = true
    sideBrand.rotation.y = side * Math.PI / 2
    sideBrand.position.set(canopyX + side * (canopyW / 2 + .34), 5.66, canopyZ)
    shell.add(sideBrand)
  }

  // ── LED price totem near the store path.
  part(.3, 4.3, .3, darkSteel, -16.85, 2.15, 22.3)
  part(.62, .16, .62, concrete, -16.85, .08, 22.3)
  const priceBoard = board(512, 424)
  paintPriceBoard(priceBoard)
  const priceMesh = signMesh(priceBoard, 2.9, 2.4)
  priceMesh.rotation.y = Math.PI / 2
  priceMesh.position.set(-16.68, 3.0, 22.3)
  shell.add(priceMesh)
  part(.16, 2.64, 2.96, darkSteel, -16.8, 3.0, 22.3)
  obstacles.push({ x: -16.85, z: 22.3, w: .42, d: .42 })

  bakeStaticGroup(shell, { plainStandard: true, skip: mesh => mesh.userData.dynamic === true || hasDynamicParent(mesh) })
  pump.add(shell)

  // ── Dynamic parts added after baking: live dispenser screens, brushes, water spray and foam.
  const screens: BoardTexture[] = []
  for (let i = 0; i < 3; i += 1) {
    for (const side of [-1, 1]) {
      const screenBoard = board(256, 160)
      paintDispenserScreen(screenBoard, `FUEL ${i + 1}`, 'READY', '₹0.00', false)
      const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(.52, .34), new THREE.MeshBasicMaterial({ map: screenBoard.texture }))
      screenMesh.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2
      screenMesh.position.set(PETROL.fuelIslands[i] + side * .404, 1.74, 19.4)
      screenMesh.userData.dynamic = true
      pump.add(screenMesh)
      screens.push(screenBoard)
    }
  }
  // Spinning bristle brushes with a striped texture.
  const bristles = bristleTexture()
  if (bristles) bristles.repeat.set(4, 1)
  const brushMat = new THREE.MeshStandardMaterial({ color: bristles ? '#ffffff' : '#2f86a8', map: bristles ?? undefined, roughness: .86 })
  const brushes: THREE.Mesh[] = []
  for (const x of [washX - 1.12, washX + 1.12]) {
    const brush = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, 2.5, 20), brushMat)
    brush.position.set(x, 1.5, washZ); brush.castShadow = true
    pump.add(brush)
    brushes.push(brush)
  }
  const topBrush = new THREE.Mesh(new THREE.CylinderGeometry(.4, .4, 2.0, 20), brushMat)
  topBrush.rotation.z = Math.PI / 2
  topBrush.position.set(washX, 2.42, washZ)
  topBrush.castShadow = true
  pump.add(topBrush)
  brushes.push(topBrush)
  // Water spray jets around the car.
  const sprayGroup = new THREE.Group()
  sprayGroup.name = 'car-wash-spray'
  sprayGroup.position.set(washX, 0, washZ)
  for (let i = 0; i < 12; i += 1) {
    const jet = new THREE.Mesh(new THREE.ConeGeometry(.16, 1.9, 6, 1, true), new THREE.MeshBasicMaterial({ color: '#d6f2ff', transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide }))
    const angle = (i / 12) * Math.PI * 2
    const radius = .78 + (i % 3) * .14
    jet.position.set(Math.cos(angle) * radius, 1.05 + (i % 2) * .5, Math.sin(angle) * 1.55)
    jet.rotation.z = Math.cos(angle) * .7
    jet.rotation.x = Math.PI + Math.sin(angle) * .25
    jet.visible = false
    sprayGroup.add(jet)
  }
  sprayGroup.visible = false
  pump.add(sprayGroup)
  // Foam cluster that follows the car inside the wash.
  const foamGroup = new THREE.Group()
  foamGroup.name = 'car-wash-foam'
  for (let i = 0; i < 10; i += 1) {
    const foam = new THREE.Mesh(new THREE.SphereGeometry(.24 + (i % 3) * .05, 9, 7), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .7, transparent: true, opacity: .82 }))
    const angle = (i / 10) * Math.PI * 2
    foam.position.set(Math.cos(angle) * .82, .85 + (i % 3) * .26, Math.sin(angle) * 1.5)
    foam.visible = false
    foamGroup.add(foam)
  }
  foamGroup.visible = false
  pump.add(foamGroup)

  // ── Live fuel gauge mounted by the entry drive (readable from both sides).
  const gaugeX = -38.9, gaugeZ = 25.52
  part(.16, 3.3, .16, darkSteel, gaugeX - 1.72, 1.65, gaugeZ + .01)
  part(.16, 3.3, .16, darkSteel, gaugeX + 1.72, 1.65, gaugeZ + .01)
  obstacles.push({ x: gaugeX - 1.72, z: gaugeZ + .01, w: .24, d: .24 }, { x: gaugeX + 1.72, z: gaugeZ + .01, w: .24, d: .24 })
  const gauge = board(512, 220)
  paintFuelGauge(gauge, 0, PETROL.capacity, true)
  const gaugeMesh = signMesh(gauge, 2.9, 1.26)
  gaugeMesh.position.set(gaugeX, 2.52, gaugeZ + .075)
  pump.add(gaugeMesh)
  const gaugeBack = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.26), new THREE.MeshBasicMaterial({ map: gauge.texture }))
  gaugeBack.rotation.y = Math.PI
  gaugeBack.position.set(gaugeX, 2.52, gaugeZ - .045)
  pump.add(gaugeBack)
  part(3.06, 1.42, .1, darkSteel, gaugeX, 2.52, gaugeZ + .015)
  part(2.9, .05, .1, stripLit, gaugeX, 3.31, gaugeZ + .1)

  // ── Big service board just outside the forecourt: switch fuel and car wash ON / OFF for arriving cars.
  const boardX = PETROL.boardX, boardZ = PETROL.boardZ
  for (const dx of [-1.78, 1.78]) {
    part(.16, 4.6, .16, darkSteel, boardX + dx, 2.3, boardZ)
    part(.46, .14, .46, concrete, boardX + dx, .07, boardZ)
  }
  part(3.86, 3.5, .16, darkSteel, boardX, 2.72, boardZ)
  part(4.1, .28, .56, redPaint, boardX, 4.62, boardZ)
  part(3.7, .07, .1, lampLit, boardX, 4.45, boardZ + .26)
  const serviceBoard = board(512, 480)
  paintServiceBoard(serviceBoard, new Set())
  const serviceBoardMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.56, 3.28), new THREE.MeshBasicMaterial({ map: serviceBoard.texture }))
  serviceBoardMesh.position.set(boardX, 2.72, boardZ + .085)
  serviceBoardMesh.userData.dynamic = true
  pump.add(serviceBoardMesh)
  const serviceBoardBack = new THREE.Mesh(new THREE.PlaneGeometry(3.56, 3.28), new THREE.MeshBasicMaterial({ map: serviceBoard.texture }))
  serviceBoardBack.rotation.y = Math.PI
  serviceBoardBack.position.set(boardX, 2.72, boardZ - .085)
  serviceBoardBack.userData.dynamic = true
  pump.add(serviceBoardBack)
  obstacles.push({ x: boardX, z: boardZ, w: 4.0, d: .42 })

  pump.visible = false
  // "For sale" board shown until the pump is unlocked.
  const lockedBoard = new THREE.Group()
  lockedBoard.name = 'petrol-pump-for-sale'
  for (const z of [19.1, 22.1]) lockedBoard.add(at(box(.18, 3.2, .18, '#3a4547', .5, .4), -16.3, 1.6, z))
  const saleBoard = board(512, 240)
  paintBoard(saleBoard, '#7a1d17', [
    { text: 'PETROL PUMP FOR SALE', size: 44, color: '#ffe8b0', y: 70 },
    { text: 'UNLOCK IN STORE OFFICE', size: 38, color: '#ffffff', y: 132 },
    { text: `₹${PETROL.cost.toLocaleString('en-IN')} · PETROL · DIESEL · CAR WASH · AIR · OIL · TYRE`, size: 22, color: '#ffd9b0', y: 196 },
  ])
  const saleMesh = signMesh(saleBoard, 3.6, 1.7)
  saleMesh.rotation.y = Math.PI / 2
  saleMesh.position.set(-16.18, 2.55, 20.6)
  lockedBoard.add(saleMesh)
  return { pump, lockedBoard, gauge, gaugeMesh, brushes, sprayGroup, foamGroup, screens, priceBoard, serviceBoard, obstacles }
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
