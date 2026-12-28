import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type HumanRig = {
  root: THREE.Group
  legL: THREE.Group
  legR: THREE.Group
  armL: THREE.Group
  armR: THREE.Group
  head: THREE.Group
}

type Rng = () => number

function makeRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(list: T[], r: Rng): T {
  return list[Math.floor(r() * list.length) % list.length]
}

const SKIN = ['#6d422c', '#855437', '#9f6746', '#b37a55', '#c68f68', '#d5a37d', '#8a5a3e', '#5e3927', '#e0ac82', '#c68a5f']
const HAIR = ['#1b1715', '#2a201c', '#3d2a1f', '#573b28', '#6f4a2c', '#95806a', '#141317', '#48342a', '#b9b5aa', '#d0ccc0']
const SHIRT = ['#1f6a60', '#5c3372', '#c26a2a', '#2f4f80', '#98343f', '#4c7440', '#8b5d2c', '#2f7480', '#b04a22', '#57437a', '#3f6a57', '#9c6a4c', '#d7d2c4', '#e6b23c', '#31556b', '#7a3040', '#d95f4a', '#3f7fbf', '#e6a23c', '#4f9a6a']
const PANTS = ['#2c3747', '#3d3a30', '#25313a', '#544435', '#35364a', '#28322d', '#4a4f63', '#5b4636', '#33465c', '#3b3f45']
const SHOES = ['#2a2420', '#332b25', '#1f2329', '#40342b', '#3a3230', '#5a4436']

export function buildHuman(seed: number, options?: { woman?: boolean; scale?: number }): HumanRig {
  const r = makeRng(seed)
  const woman = options?.woman ?? (r() < 0.45)
  const scale = options?.scale ?? (0.92 + r() * 0.14)

  const skinColor = pick(SKIN, r)
  const hairColor = r() < 0.12 ? pick(['#b9b5aa', '#d0ccc0', '#9d9a92'], r) : pick(HAIR, r)
  const shirtColor = pick(SHIRT, r)
  const pantsColor = pick(PANTS, r)
  const shoeColor = pick(SHOES, r)
  const irisColor = pick(['#3a2416', '#2f4b63', '#3f5b3a', '#1f1c1b', '#5b3a2a'], r)

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62, metalness: 0.02 })
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.78, metalness: 0.02 })
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.82, metalness: 0.02 })
  const shoeMat = new THREE.MeshStandardMaterial({ color: shoeColor, roughness: 0.6, metalness: 0.05 })
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.85, metalness: 0.02 })
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: '#f6f3ea', roughness: 0.3 })
  const irisMat = new THREE.MeshStandardMaterial({ color: irisColor, roughness: 0.4 })
  const lipMat = new THREE.MeshStandardMaterial({ color: pick(['#8c4a44', '#a25c54', '#7b3d3c'], r), roughness: 0.5 })

  const root = new THREE.Group()

  const h = woman ? 0.96 : 1.0

  // Torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.23, 0.4, 8, 16), shirtMat)
  torso.position.y = 1.04 * h
  torso.scale.set(1, 1, woman ? 0.82 : 0.88)
  torso.castShadow = false
  torso.receiveShadow = false
  root.add(torso)

  // Chest
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), shirtMat)
  chest.position.y = 1.24 * h
  chest.scale.set(woman ? 1.08 : 1.04, 0.46, woman ? 0.86 : 0.82)
  chest.castShadow = false
  root.add(chest)

  // Hips
  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), pantsMat)
  hips.position.y = 0.78 * h
  hips.scale.set(woman ? 1.06 : 1.0, 0.62, 0.88)
  hips.castShadow = false
  root.add(hips)

  // Belt
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.055, 16), new THREE.MeshStandardMaterial({ color: '#2e231b', roughness: 0.7 }))
  belt.position.y = 0.83 * h
  belt.scale.z = woman ? 0.86 : 0.9
  belt.castShadow = false
  root.add(belt)
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.03), new THREE.MeshStandardMaterial({ color: '#d9c28a', metalness: 0.7, roughness: 0.25 }))
  buckle.position.set(0, 0.83 * h, 0.24 * (woman ? 0.86 : 0.9))
  buckle.castShadow = false
  root.add(buckle)

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 0.13, 10), skinMat)
  neck.position.y = 1.36 * h
  neck.castShadow = false
  root.add(neck)
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 6, 14), new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.8 }))
  collar.position.set(0, 1.4 * h, 0)
  collar.rotation.x = Math.PI / 2
  collar.castShadow = false
  root.add(collar)

  // Head group
  const head = new THREE.Group()
  head.name = 'head'
  head.position.y = 1.46 * h

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.222, 24, 18), skinMat)
  skull.scale.set(0.94, 1.07, 0.96)
  skull.castShadow = false
  head.add(skull)

  // Face (front is +z)
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), skinMat)
  face.position.set(0, -0.02, 0.06)
  face.scale.set(1.02, 0.82, 0.92)
  face.castShadow = false
  head.add(face)

  // Ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat)
    ear.position.set(side * 0.21, 0.02, -0.02)
    ear.scale.set(0.5, 1.0, 0.7)
    ear.castShadow = false
    head.add(ear)
  }

  // Nose
  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.05, 4, 8), skinMat)
  nose.position.set(0, 0.0, 0.21)
  nose.rotation.x = Math.PI / 2
  nose.castShadow = false
  head.add(nose)

  // Mouth
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.016, 0.018), lipMat)
  mouth.position.set(0, -0.072, 0.205)
  mouth.rotation.x = 0.08
  mouth.castShadow = false
  head.add(mouth)

  // Eyes
  for (const side of [-1, 1]) {
    const eyeWhite = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), eyeWhiteMat)
    eyeWhite.position.set(side * 0.082, 0.06, 0.182)
    eyeWhite.scale.set(1, 0.82, 0.55)
    eyeWhite.castShadow = false
    head.add(eyeWhite)

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), irisMat)
    iris.position.set(side * 0.082, 0.06, 0.204)
    iris.castShadow = false
    head.add(iris)

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), new THREE.MeshStandardMaterial({ color: '#101010', roughness: 0.2 }))
    pupil.position.set(side * 0.082, 0.06, 0.222)
    pupil.castShadow = false
    head.add(pupil)

    // Brow
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.014, 0.02), hairMat)
    brow.position.set(side * 0.082, 0.118, 0.195)
    brow.rotation.z = side * -0.12
    brow.castShadow = false
    head.add(brow)
  }

  // Hair
  const hairStyle = Math.floor(r() * 5)
  if (hairStyle === 0) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.232, 18, 12), hairMat)
    cap.position.set(0, 0.095, -0.012)
    cap.scale.set(0.98, 0.62, 1.0)
    cap.castShadow = false
    head.add(cap)
    const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.075, 0.05), hairMat)
    fringe.position.set(0, 0.2, 0.178)
    fringe.rotation.x = -0.28
    fringe.castShadow = false
    head.add(fringe)
  } else if (hairStyle === 1) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.232, 18, 12), hairMat)
    cap.position.set(0, 0.095, -0.012)
    cap.scale.set(0.98, 0.62, 1.0)
    cap.castShadow = false
    head.add(cap)
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), hairMat)
    bun.position.set(0, 0.32, -0.12)
    bun.castShadow = false
    head.add(bun)
    for (const side of [-1, 1]) {
      const sideHair = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.08), hairMat)
      sideHair.position.set(side * 0.21, 0.05, -0.03)
      sideHair.castShadow = false
      head.add(sideHair)
    }
  } else if (hairStyle === 2) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.232, 18, 12), hairMat)
    cap.position.set(0, 0.095, -0.012)
    cap.scale.set(0.98, 0.62, 1.0)
    cap.castShadow = false
    head.add(cap)
    const pony = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.3, 4, 8), hairMat)
    pony.position.set(0, -0.06, -0.16)
    pony.scale.z = 0.5
    pony.castShadow = false
    head.add(pony)
    for (const side of [-1, 1]) {
      const sideHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.26, 4, 8), hairMat)
      sideHair.position.set(side * 0.2, -0.06, 0.0)
      sideHair.castShadow = false
      head.add(sideHair)
    }
  } else if (hairStyle === 3) {
    for (let i = 0; i < 5; i += 1) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), hairMat)
      tuft.position.set((i - 2) * 0.085, 0.17 + (i % 2) * 0.035, -0.03 - (i % 2) * 0.05)
      tuft.castShadow = false
      head.add(tuft)
    }
    for (const side of [-1, 1]) {
      const sideTuft = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), hairMat)
      sideTuft.position.set(side * 0.18, 0.09, -0.1)
      sideTuft.castShadow = false
      head.add(sideTuft)
    }
  } else {
    const beanieColor = pick(['#b3402f', '#2e5b7a', '#3a6e4a', '#d1a13a', '#5b3f8c'], r)
    const beanieMat = new THREE.MeshStandardMaterial({ color: beanieColor, roughness: 0.8 })
    const beanie = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.238, 0.16, 18), beanieMat)
    beanie.position.y = 0.19
    beanie.castShadow = false
    head.add(beanie)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.228, 0.032, 6, 20), new THREE.MeshStandardMaterial({ color: '#efe7d6', roughness: 0.7 }))
    rim.position.y = 0.125
    rim.rotation.x = Math.PI / 2
    rim.castShadow = false
    head.add(rim)
  }

  // Glasses for some
  if (r() < 0.25 && hairStyle !== 4) {
    const frameMat = new THREE.MeshStandardMaterial({ color: '#33383a', roughness: 0.4, metalness: 0.3 })
    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.008, 5, 14), frameMat)
      ring.position.set(side * 0.082, 0.06, 0.212)
      ring.castShadow = false
      head.add(ring)
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.012), frameMat)
    bridge.position.set(0, 0.06, 0.215)
    bridge.castShadow = false
    head.add(bridge)
  }

  // Beard for some men
  if (!woman && r() < 0.3) {
    const beardMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.9 })
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), beardMat)
    beard.position.set(0, -0.12, 0.15)
    beard.scale.set(1.1, 0.7, 0.6)
    beard.castShadow = false
    head.add(beard)
  }

  root.add(head)

  // Arms
  const armL = new THREE.Group()
  const armR = new THREE.Group()
  armL.name = 'arm-l'
  armR.name = 'arm-r'
  armL.position.set(-0.3, 1.22 * h, 0)
  armR.position.set(0.3, 1.22 * h, 0)

  for (const [arm, side] of [[armL, -1], [armR, 1]] as [THREE.Group, number][]) {
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.22, 6, 12), shirtMat)
    upper.position.y = -0.14
    upper.rotation.z = side * 0.06
    upper.castShadow = false
    arm.add(upper)

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.19, 6, 10), skinMat)
    forearm.position.set(side * 0.015, -0.4, 0.015)
    forearm.castShadow = false
    arm.add(forearm)

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), skinMat)
    hand.position.set(side * 0.01, -0.55, 0.03)
    hand.scale.set(0.9, 1.1, 0.82)
    hand.castShadow = false
    arm.add(hand)

    // Thumb
    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), skinMat)
    thumb.position.set(side * -0.04, -0.5, 0.065)
    thumb.castShadow = false
    arm.add(thumb)
  }
  root.add(armL, armR)

  // Legs
  const legL = new THREE.Group()
  const legR = new THREE.Group()
  legL.name = 'leg-l'
  legR.name = 'leg-r'
  legL.position.set(-0.12, 0.86 * h, 0)
  legR.position.set(0.12, 0.86 * h, 0)

  for (const [leg, side] of [[legL, -1], [legR, 1]] as [THREE.Group, number][]) {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.26, 6, 12), pantsMat)
    thigh.position.y = -0.18
    thigh.castShadow = false
    leg.add(thigh)

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.28, 6, 10), pantsMat)
    calf.position.y = -0.5
    calf.castShadow = false
    leg.add(calf)

    // Sock
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.05, 10), shirtMat)
    sock.position.y = -0.72
    sock.castShadow = false
    leg.add(sock)

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.085, 0.27), shoeMat)
    shoe.position.set(side > 0 ? 0.04 : -0.04, -0.8, 0.055)
    shoe.castShadow = false
    leg.add(shoe)

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.158, 0.028, 0.275), new THREE.MeshStandardMaterial({ color: '#d9d4c7', roughness: 0.7 }))
    sole.position.set(side > 0 ? 0.04 : -0.04, -0.852, 0.055)
    sole.castShadow = false
    leg.add(sole)
  }
  root.add(legL, legR)

  // Woman bust detail
  if (woman) {
    const bust = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), shirtMat)
    bust.position.set(0, 1.2, 0.18)
    bust.scale.set(1.1, 0.9, 0.6)
    bust.castShadow = false
    root.add(bust)
  }

  root.scale.setScalar(scale)
  return { root, legL, legR, armL, armR, head }
}

/** One shared material for every background town person: colour lives in the vertex data. */
export const townHumanMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 })

function paintPart(geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  geo.scale(sx, sy, sz)
  if (rx) geo.rotateX(rx)
  if (ry) geo.rotateY(ry)
  if (rz) geo.rotateZ(rz)
  geo.translate(x, y, z)
  const c = new THREE.Color(color)
  const count = geo.attributes.position.count
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) { data[i * 3] = c.r; data[i * 3 + 1] = c.g; data[i * 3 + 2] = c.b }
  geo.setAttribute('color', new THREE.BufferAttribute(data, 3))
  return geo
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false)
  for (const part of parts) part.dispose()
  return merged ?? new THREE.BufferGeometry()
}

/**
 * Lightweight shared-material person for the streamed town. Looks the same from the street,
 * but uses 5 draw calls (body, two arms, two legs) instead of 35+ meshes and materials.
 */
export function buildTownHuman(seed: number, options?: { woman?: boolean; scale?: number }): HumanRig {
  const r = makeRng(seed)
  const woman = options?.woman ?? (r() < 0.45)
  const scale = options?.scale ?? (0.92 + r() * 0.14)
  const skin = pick(SKIN, r)
  const hair = r() < 0.12 ? pick(['#b9b5aa', '#d0ccc0', '#9d9a92'], r) : pick(HAIR, r)
  const shirt = pick(SHIRT, r)
  const pants = pick(PANTS, r)
  const shoes = pick(SHOES, r)
  const h = woman ? 0.96 : 1.0

  const root = new THREE.Group()
  const bodyParts: THREE.BufferGeometry[] = [
    paintPart(new THREE.CylinderGeometry(0.22, 0.26, 0.62, 8), shirt, 0, 1.05 * h, 0, 0, 0, 0, 1, 1, 0.72),
    paintPart(new THREE.SphereGeometry(0.27, 8, 6), shirt, 0, 1.32 * h, 0, 0, 0, 0, 1, 0.5, 0.72),
    paintPart(new THREE.CylinderGeometry(0.24, 0.22, 0.22, 8), pants, 0, 0.74 * h, 0, 0, 0, 0, 1, 1, 0.75),
    paintPart(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 6), skin, 0, 1.42 * h, 0),
    paintPart(new THREE.SphereGeometry(0.21, 10, 8), skin, 0, 1.6 * h, 0, 0, 0, 0, 0.92, 1.08, 0.96),
    paintPart(new THREE.SphereGeometry(0.22, 10, 8), hair, 0, 1.66 * h, -0.01, 0, 0, 0, 0.95, 0.62, 1.0),
  ]
  if (woman) {
    bodyParts.push(paintPart(new THREE.CapsuleGeometry(0.1, 0.26, 3, 6), hair, 0, 1.44 * h, -0.13, 0, 0, 0, 1, 1, 0.55))
  }
  const bodyMesh = new THREE.Mesh(mergeParts(bodyParts), townHumanMaterial)
  root.add(bodyMesh)

  const makeLimb = (x: number, y: number, parts: THREE.BufferGeometry[]): THREE.Group => {
    const g = new THREE.Group()
    g.position.set(x, y, 0)
    g.add(new THREE.Mesh(mergeParts(parts), townHumanMaterial))
    root.add(g)
    return g
  }

  const armParts = (side: number): THREE.BufferGeometry[] => [
    paintPart(new THREE.CapsuleGeometry(0.065, 0.22, 3, 6), shirt, side * 0.01, -0.15, 0),
    paintPart(new THREE.CapsuleGeometry(0.052, 0.2, 3, 6), skin, side * 0.015, -0.41, 0.015),
    paintPart(new THREE.SphereGeometry(0.066, 6, 5), skin, side * 0.01, -0.56, 0.03),
  ]
  const legParts = (side: number): THREE.BufferGeometry[] => [
    paintPart(new THREE.CapsuleGeometry(0.085, 0.5, 3, 6), pants, 0, -0.36, 0),
    paintPart(new THREE.BoxGeometry(0.15, 0.09, 0.26), shoes, side * 0.02, -0.81, 0.05),
  ]

  const armL = makeLimb(-0.3, 1.22 * h, armParts(-1))
  const armR = makeLimb(0.3, 1.22 * h, armParts(1))
  const legL = makeLimb(-0.12, 0.86 * h, legParts(-1))
  const legR = makeLimb(0.12, 0.86 * h, legParts(1))
  const head = new THREE.Group()
  head.position.y = 1.6 * h
  root.add(head)

  root.scale.setScalar(scale)
  return { root, legL, legR, armL, armR, head }
}
