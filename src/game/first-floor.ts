import * as THREE from 'three'

/** First-floor showroom above the market: unlock with cash, then use the stairs. */
export const FIRST_FLOOR = {
  cost: 5000,
  centerX: 26,
  minX: 20.8,
  maxX: 31.2,
  minZ: -13.2,
  maxZ: 12.6,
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
const cyl = (rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, segments = 16): THREE.Mesh => {
  const part = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), material)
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
  return group
}

/** Builds the first-floor showroom in its own coordinates above/next to the market. */
export function buildFirstFloor(): { group: THREE.Group; obstacles: { x: number; z: number; w: number; d: number }[] } {
  const group = new THREE.Group()
  group.name = 'first-floor-showroom'
  const cx = FIRST_FLOOR.centerX
  const obstacles: { x: number; z: number; w: number; d: number }[] = []
  const wallMat = surface('#f3ead9', .86)
  const trimMat = surface('#c8a26e', .72)
  const floorMat = surface('#b98c5d', .62)
  const darkMat = surface('#2d3a3c', .55)

  // Shell: floor, walls, ceiling with skylight panels.
  const floor = block(12.4, .18, 27.8, floorMat, cx, -.09, -.3)
  floor.castShadow = false
  group.add(floor)
  for (let i = 0; i < 13; i++) {
    const plank = block(.04, .015, 27.6, surface('#a87a4c', .7), cx - 5.6 + i * .93, .005, -.3)
    plank.castShadow = false
    group.add(plank)
  }
  group.add(block(.24, 3.7, 27.8, wallMat, cx - 6.1, 1.85, -.3))
  group.add(block(.24, 3.7, 27.8, wallMat, cx + 6.1, 1.85, -.3))
  group.add(block(12.4, 3.7, .24, wallMat, cx, 1.85, -14.15))
  group.add(block(12.4, 3.7, .24, wallMat, cx, 1.85, 13.55))
  group.add(block(12.6, .2, 28, surface('#f7f2e6', .9), cx, 3.72, -.3))
  for (const z of [-8, 0, 8]) {
    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.4, .06, .9), new THREE.MeshStandardMaterial({ color: '#fff7e2', emissive: '#fff0c4', emissiveIntensity: .16, roughness: .35 }))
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
    group.add(block(.32, Math.max(.12, y), 1.4, surface('#d8cebb', .8), Math.min(x, cx - 5.9), Math.max(.08, y / 2), FIRST_FLOOR.topStair.z))
  }
  group.add(block(1.7, .9, .09, surface('#b38a3c', .6, .2), FIRST_FLOOR.topStair.x + .55, .55, FIRST_FLOOR.topStair.z + .95))

  // Left wall: home & lifestyle display shelves with colourful goods.
  const shelfMat = surface('#7a5b3c', .72)
  const productColors = ['#c9463e', '#e2a53a', '#4d8c5f', '#3f74a8', '#8d5aa1', '#d8d2c0', '#e07a3a', '#2f8f8a']
  for (let unit = 0; unit < 3; unit++) {
    const z = -8.2 + unit * 3.0
    const x = cx - 5.7
    group.add(block(.62, 2.1, 2.5, shelfMat, x, 1.05, z))
    for (let row = 0; row < 4; row++) {
      const y = .34 + row * .5
      group.add(block(.68, .05, 2.5, trimMat, x + .02, y, z))
      for (let i = 0; i < 7; i++) {
        const color = productColors[(unit * 5 + row * 3 + i) % productColors.length]
        const w = .18 + (i % 3) * .05
        const item = block(.3, .26 + (i % 2) * .1, w, surface(color, .68), x + .2, y + .17, z - 1.02 + i * .34)
        group.add(item)
      }
    }
    obstacles.push({ x: x + .2, z, w: .8, d: 2.55 })
  }

  // Living area: rug, sofa, coffee table, TV unit on the right wall.
  const rug = new THREE.Mesh(new THREE.BoxGeometry(4.6, .03, 3.4), surface('#7d3b38', .95))
  rug.position.set(cx + 2.0, .03, 5.6)
  rug.receiveShadow = true
  group.add(rug)
  const rugTrim = new THREE.Mesh(new THREE.BoxGeometry(4.0, .032, 2.8), surface('#d7b878', .95))
  rugTrim.position.set(cx + 2.0, .04, 5.6)
  group.add(rugTrim)
  const sofaMat = surface('#4b6570', .88)
  const cushionMat = surface('#c98b4b', .9)
  const sofaX = cx + 2.2, sofaZ = 7.5
  group.add(block(3.0, .42, 1.0, sofaMat, sofaX, .34, sofaZ))
  group.add(block(3.0, .78, .26, sofaMat, sofaX, .78, sofaZ + .4))
  for (const side of [-1, 1]) group.add(block(.26, .68, 1.0, sofaMat, sofaX + side * 1.38, .55, sofaZ))
  for (const dx of [-.72, .72]) group.add(block(1.3, .18, .82, cushionMat, sofaX + dx, .6, sofaZ - .04))
  for (const dx of [-.85, .85]) group.add(block(.42, .4, .16, surface('#e8d7b5', .9), sofaX + dx, .86, sofaZ + .2))
  obstacles.push({ x: sofaX, z: sofaZ, w: 3.1, d: 1.15 })
  const tableMat = surface('#6d4c33', .62)
  group.add(block(1.5, .08, .8, tableMat, sofaX, .48, 4.0))
  for (const dx of [-.62, .62]) for (const dz of [-.28, .28]) group.add(block(.08, .45, .08, tableMat, sofaX + dx, .225, 4.0 + dz))
  group.add(cyl(.11, .08, .16, surface('#3d6c5a', .35), sofaX, .6, 4.0))
  obstacles.push({ x: sofaX, z: 4.0, w: 1.6, d: .9 })
  const tvX = cx + 5.72
  group.add(block(.45, .62, 2.8, darkMat, tvX, .31, 5.6))
  const tv = new THREE.Mesh(new THREE.BoxGeometry(.06, 1.15, 2.1), new THREE.MeshStandardMaterial({ color: '#12262d', emissive: '#2d6f86', emissiveIntensity: .24, roughness: .25, metalness: .2 }))
  tv.position.set(tvX - .22, 1.55, 5.6)
  group.add(tv)
  obstacles.push({ x: tvX, z: 5.6, w: .55, d: 2.9 })

  // Dining corner and plants.
  const diningX = cx - 2.0, diningZ = 9.6
  group.add(block(1.7, .09, 1.0, tableMat, diningX, .78, diningZ))
  for (const dx of [-.72, .72]) for (const dz of [-.38, .38]) group.add(block(.09, .76, .09, tableMat, diningX + dx, .38, diningZ + dz))
  for (const dx of [-1.05, 1.05]) {
    group.add(block(.42, .06, .42, surface('#c8a26e', .8), diningX + dx, .48, diningZ))
    group.add(block(.42, .55, .06, surface('#c8a26e', .8), diningX + dx * 1.16, .76, diningZ))
    for (const dz of [-.16, .16]) group.add(block(.06, .46, .06, tableMat, diningX + dx, .23, diningZ + dz))
  }
  obstacles.push({ x: diningX, z: diningZ, w: 2.5, d: 1.1 })
  for (const [px, pz] of [[cx - 4.6, 12.2], [cx + 4.7, -11.8], [cx - 4.7, -12.2], [cx + 4.8, 12.2]] as number[][]) {
    group.add(cyl(.3, .24, .5, surface('#a86b45', .8), px, .25, pz))
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(.55, 12, 10), surface('#3e7a4c', .82))
    leaves.position.set(px, 1.0, pz)
    leaves.scale.set(1, 1.3, 1)
    leaves.castShadow = true
    group.add(leaves)
    group.add(cyl(.28, .32, .22, surface('#3e7a4c', .85), px, .72, pz))
    obstacles.push({ x: px, z: pz, w: .8, d: .8 })
  }

  // Framed wall art and a welcome sign over the stairwell.
  for (const [ax, az, aw] of [[cx - 3.4, -13.98, 1.1], [cx - 1.2, -13.98, 1.5], [cx + 1.4, -13.98, .9]] as number[][]) {
    group.add(block(aw, aw * .68, .05, surface('#5d4a36', .6), ax, 2.25, az))
    group.add(block(aw - .14, aw * .68 - .14, .06, surface(['#d98b4a', '#4f8c9c', '#c95a5a'][Math.floor((ax + 10) * 3) % 3], .6), ax, 2.25, az + .02))
  }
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
    ctx.font = 'bold 30px system-ui'
    ctx.fillStyle = '#cfe7db'
    ctx.fillText('HOME & LIFESTYLE SHOWROOM', 384, 122)
  }
  const signTexture = new THREE.CanvasTexture(signCanvas)
  signTexture.colorSpace = THREE.SRGBColorSpace
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, .95), new THREE.MeshBasicMaterial({ map: signTexture, side: THREE.DoubleSide }))
  sign.position.set(cx, 2.95, -13.98)
  group.add(sign)

  // Soft warm showroom lighting (hidden with the group until the floor is unlocked).
  for (const z of [-7.5, 0.5, 8.5]) {
    const lamp = new THREE.PointLight('#ffe9c6', .38, 13, 1.8)
    lamp.position.set(cx, 3.15, z)
    group.add(lamp)
  }

  return { group, obstacles }
}
