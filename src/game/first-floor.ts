import * as THREE from 'three'
import { bakeStaticGroup } from './geometry-bake'

/** Second-floor showroom above the market: unlock with cash, then use the stairs. */
export const FIRST_FLOOR = {
  cost: 5000,
  centerX: 26,
  minX: 20.8,
  maxX: 31.2,
  minZ: -13.2,
  maxZ: 12.6,
  buildMinX: 20.4,
  buildMaxX: 31.6,
  buildMinZ: -13.6,
  buildMaxZ: 13.2,
  stairZone: { x: 21.9, z: -11.9, w: 3.1, d: 3.4 },
  groundStair: { x: 11.6, z: -12.6 },
  topStair: { x: 21.25, z: -11.9 },
} as const

const surface = (color: string, roughness = .75, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
const block = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
  const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  part.position.set(x, y, z)
  part.castShadow = true
  part.receiveShadow = true
  return part
}
/**
 * Walkable staircase in the market corner with a top landing and a door to the second floor.
 * The door stays closed until the ₹5,000 permit is paid; `setStairLock` swings it open.
 */
export const STAIR = { run: 2.7, rise: 3.3, bottomX: 10.75, topX: 13.45, halfWidth: .78 } as const

export function buildStairs(locked: boolean): THREE.Group {
  const group = new THREE.Group()
  group.name = 'first-floor-stairs'
  const stepMat = surface('#c9a878', .72)
  const riserMat = surface('#efe3cf', .8)
  const railMat = surface('#2f4a44', .45, .35)
  const trimMat = surface('#b38a3c', .6, .2)
  const frameMat = surface('#31514a', .5, .3)
  const { run, rise } = STAIR
  const steps = 14
  for (let i = 0; i < steps; i++) {
    const h = (i + 1) / steps * rise
    const x = -run / 2 + (i + .5) * (run / steps)
    group.add(block(run / steps + .02, h, 1.32, riserMat, x, h / 2, 0))
    group.add(block(run / steps + .05, .06, 1.42, stepMat, x, h + .01, 0))
  }
  // Closed side stringers and full-length handrails so the staircase reads as complete.
  const slope = Math.atan2(rise, run), length = Math.hypot(run, rise)
  for (const z of [-.72, .72]) {
    const stringer = block(length + .1, .32, .08, stepMat, 0, rise / 2 - .12, z)
    stringer.rotation.z = slope
    group.add(stringer)
    const rail = block(length + .1, .09, .075, railMat, 0, rise / 2 + 1.0, z)
    rail.rotation.z = slope
    group.add(rail)
    for (let i = 0; i <= 4; i++) {
      const t = i / 4, px = -run / 2 + t * run, py = t * rise
      group.add(block(.06, 1.0, .06, railMat, px, py + .5, z))
    }
  }
  // Upper landing and door frame.
  group.add(block(.62, .16, 1.54, stepMat, run / 2 + .3, rise - .08, 0))
  const doorX = run / 2 + .6
  for (const z of [-.68, .68]) group.add(block(.14, 2.3, .12, frameMat, doorX, rise + 1.15, z))
  group.add(block(.16, .16, 1.5, frameMat, doorX, rise + 2.3, 0))
  // Door panel on a hinge. Closed at first; it swings open after the permit is paid.
  const door = new THREE.Group()
  door.name = 'stair-door'
  door.position.set(doorX, rise, -.62)
  door.add(block(.075, 2.14, 1.24, surface('#8a5a34', .58), 0, 1.07, .62))
  door.add(block(.085, 1.7, .86, surface('#c79b62', .55), 0, 1.1, .62))
  door.add(block(.11, .05, .2, trimMat, -.09, 1.05, 1.1))
  door.rotation.y = locked ? 0 : 1.35
  group.add(door)
  const lockMat = new THREE.MeshStandardMaterial({ color: locked ? '#e0453a' : '#3be07a', emissive: locked ? '#e0453a' : '#3be07a', emissiveIntensity: 1.2, roughness: .35 })
  const lockLight = new THREE.Mesh(new THREE.SphereGeometry(.055, 12, 10), lockMat)
  lockLight.name = 'stair-lock-light'
  lockLight.position.set(doorX - .1, rise + 1.2, 0)
  group.add(lockLight)
  // A warm guide strip marks the bottom step.
  const glow = new THREE.Mesh(new THREE.BoxGeometry(1.44, .03, .2), new THREE.MeshStandardMaterial({ color: '#ffe2a0', emissive: '#ffc966', emissiveIntensity: .55, roughness: .4 }))
  glow.position.set(-run / 2 - .04, .05, 0)
  group.add(glow)
  bakeStaticGroup(group, { plainStandard: true, skip: mesh => { for (let node: THREE.Object3D | null = mesh.parent; node; node = node.parent) if (node.name === 'stair-door') return true; return false } })
  return group
}

/**
 * Builds the empty, clean second-floor showroom. The floor is left open so the player can
 * place and stock shelves, fridges, produce stands and hatstands here, and shoppers can buy
 * from them. Only the shell, the stair opening and the sign are fixed.
 */
export function buildFirstFloor(): { group: THREE.Group; obstacles: { x: number; z: number; w: number; d: number }[] } {
  const group = new THREE.Group()
  group.name = 'first-floor-showroom'
  const cx = FIRST_FLOOR.centerX
  const obstacles: { x: number; z: number; w: number; d: number }[] = []
  const wallMat = surface('#faf7f0', .86)
  const trimMat = surface('#c8a26e', .72)
  const floorMat = surface('#d9c6a4', .5)

  // Shell: pale polished floor, fresh walls and a ceiling with skylight panels.
  const floor = block(12.4, .18, 27.8, floorMat, cx, -.09, -.3)
  floor.castShadow = false
  group.add(floor)
  for (let i = 0; i < 13; i++) {
    const plank = block(.04, .015, 27.6, surface('#cbb58f', .55), cx - 5.6 + i * .93, .005, -.3)
    plank.castShadow = false
    group.add(plank)
  }
  // Clean border line around the open shop floor.
  for (const side of [-1, 1]) {
    group.add(block(.07, .02, 27.2, surface('#b38a3c', .6, .2), cx + side * 5.6, .012, -.3))
  }
  group.add(block(11.2, .02, .07, surface('#b38a3c', .6, .2), cx, .012, -13.8))
  group.add(block(11.2, .02, .07, surface('#b38a3c', .6, .2), cx, .012, 13.2))
  group.add(block(.24, 3.7, 27.8, wallMat, cx - 6.1, 1.85, -.3))
  group.add(block(.24, 3.7, 27.8, wallMat, cx + 6.1, 1.85, -.3))
  group.add(block(12.4, 3.7, .24, wallMat, cx, 1.85, -14.15))
  group.add(block(12.4, 3.7, .24, wallMat, cx, 1.85, 13.55))
  group.add(block(12.6, .2, 28, surface('#fdfaf2', .9), cx, 3.72, -.3))
  const skylightMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fff0c4', emissiveIntensity: .5, roughness: .35 })
  for (const z of [-8, 0, 8]) {
    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.4, .06, .9), skylightMat)
      panel.position.set(cx - 3 + i * 3, 3.58, z)
      group.add(panel)
    }
  }
  // Baseboards.
  for (const side of [-1, 1]) group.add(block(.08, .22, 27.6, trimMat, cx + side * 5.94, .12, -.3))
  group.add(block(11.9, .22, .08, trimMat, cx, .12, -14.0))
  group.add(block(11.9, .22, .08, trimMat, cx, .12, 13.4))

  // Stairwell opening and guard rail near the top stair.
  const railMat = surface('#31514a', .42, .4)
  for (const z of [FIRST_FLOOR.topStair.z - 1.0, FIRST_FLOOR.topStair.z + 1.0]) group.add(block(.08, 1.05, .08, railMat, FIRST_FLOOR.topStair.x + 1.45, .52, z))
  group.add(block(.08, .09, 2.0, railMat, FIRST_FLOOR.topStair.x + 1.45, 1.05, FIRST_FLOOR.topStair.z))
  for (let i = 0; i < 9; i++) {
    const x = FIRST_FLOOR.topStair.x + 1.6 + i * .3
    const y = 3.3 - i * .33
    group.add(block(.32, Math.max(.12, y), 1.4, surface('#e8e0cf', .8), Math.min(x, cx - 5.9), Math.max(.08, y / 2), FIRST_FLOOR.topStair.z))
  }
  group.add(block(1.7, .9, .09, surface('#b38a3c', .6, .2), FIRST_FLOOR.topStair.x + .55, .55, FIRST_FLOOR.topStair.z + .95))

  // Welcome sign over the stairwell.
  const signCanvas = document.createElement('canvas')
  signCanvas.width = 768
  signCanvas.height = 160
  const ctx = signCanvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#143f36'
    ctx.fillRect(0, 0, 768, 160)
    ctx.fillStyle = '#ffe8b0'
    ctx.font = 'bold 56px system-ui'
    ctx.textAlign = 'center'
    ctx.fillText('SECOND FLOOR', 384, 70)
    ctx.font = 'bold 28px system-ui'
    ctx.fillStyle = '#cfe7db'
    ctx.fillText('PLACE YOUR SHELVES · STOCK THEM · CUSTOMERS SHOP HERE', 384, 122)
  }
  const signTexture = new THREE.CanvasTexture(signCanvas)
  signTexture.colorSpace = THREE.SRGBColorSpace
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.12), new THREE.MeshBasicMaterial({ map: signTexture, side: THREE.DoubleSide }))
  sign.position.set(cx, 2.95, -13.98)
  group.add(sign)

  // The showroom is lit by the sky light and the boosted hemisphere light while upstairs,
  // so it needs no extra real-time lamps. Bake the shell into a few draw calls.
  bakeStaticGroup(group, { plainStandard: true })
  return { group, obstacles }
}
