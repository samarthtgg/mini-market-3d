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

export type PersonAge = 'child' | 'teen' | 'adult' | 'elderly'
export type PersonOptions = { woman?: boolean; scale?: number; age?: PersonAge; static?: boolean }

type Rng = () => number
type Xf = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }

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

const SKIN = ['#f0c8a0', '#e2b088', '#d4a074', '#c68a5f', '#b37a55', '#a06744', '#8a5a3e', '#7a4c34', '#6d422c', '#5e3927']
const HAIR = ['#141210', '#1f1a17', '#2a201c', '#3a2a20', '#4b3324', '#5d3f2a', '#17161a', '#6b5a4a', '#8a7a66']
const GRAY = ['#a8a49a', '#bfbbb0', '#918e88', '#b0aca2']
const SHIRT = ['#1f6a60', '#5c3372', '#c26a2a', '#2f4f80', '#98343f', '#4c7440', '#8b5d2c', '#2f7480', '#b04a22', '#57437a', '#3f6a57', '#9c6a4c', '#d7d2c4', '#e6b23c', '#31556b', '#7a3040', '#3f7fbf', '#4f9a6a', '#d95f4a', '#e6a23c', '#7fa6c9', '#e8dfcc', '#a3b18a', '#c98a8a', '#2f5f6a', '#6b4f2a']
const PANTS = ['#2c3747', '#3d3a30', '#25313a', '#544435', '#35364a', '#28322d', '#4a4f63', '#5b4636', '#33465c', '#3b3f45', '#2f3f5a', '#6a5a44']
const SHOES = ['#2a2420', '#332b25', '#1f2329', '#40342b', '#3a3230', '#5a4436', '#e6e0d4', '#7a3a2c']
const SAREE = ['#b8324a', '#2f7a8c', '#d4772c', '#6b3f8f', '#1f7a5a', '#c94f6a', '#a12f2f', '#3a5f9a', '#d9a13c', '#7a3b6a']
const CLOTH = ['#c96a8a', '#3f7f9a', '#7a5aa0', '#c9a14e', '#2f8a7a', '#b85c5c', '#e0d6c2', '#4a5f8a', '#8a5a3c']
const HAT = ['#b3402f', '#2e5b7a', '#3a6e4a', '#d1a13a', '#5b3f8c', '#e8e0d0', '#33383a']

/** One shared material for every person: all colour lives in the vertex data. */
export const townHumanMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76, metalness: 0.02 })

const colorCache = new Map<string, THREE.Color>()
function colorOf(value: string): THREE.Color {
  let c = colorCache.get(value)
  if (!c) { c = new THREE.Color(value); colorCache.set(value, c) }
  return c
}
function shade(color: string, factor: number): string {
  return new THREE.Color(color).multiplyScalar(factor).getStyle()
}

const mPos = new THREE.Vector3()
const mQuat = new THREE.Quaternion()
const mEuler = new THREE.Euler()
const mScale = new THREE.Vector3()
const mMatrix = new THREE.Matrix4()

/** Place a primitive like a mesh would and paint every vertex. */
function part(geometry: THREE.BufferGeometry, color: string, t: Xf = {}): THREE.BufferGeometry {
  mPos.set(t.x ?? 0, t.y ?? 0, t.z ?? 0)
  mEuler.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0)
  mQuat.setFromEuler(mEuler)
  mScale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1)
  mMatrix.compose(mPos, mQuat, mScale)
  geometry.applyMatrix4(mMatrix)
  const c = colorOf(color)
  const count = geometry.attributes.position.count
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) { data[i * 3] = c.r; data[i * 3 + 1] = c.g; data[i * 3 + 2] = c.b }
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3))
  return geometry
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (const source of parts) source.dispose()
  return merged
}

function personMesh(parts: THREE.BufferGeometry[]): THREE.Mesh {
  const mesh = new THREE.Mesh(mergeParts(parts), townHumanMaterial)
  mesh.castShadow = false
  mesh.receiveShadow = false
  return mesh
}

/** Smooth body of revolution from a list of [radius, y] points (bottom to top). */
function lathe(profile: [number, number][], segments = 16): THREE.BufferGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments)
}

// Torso outline from the waist to the neck (adult size, before girth scaling).
const TORSO: [number, number][] = [
  [0.148, 0.975], [0.153, 1.00], [0.158, 1.09], [0.170, 1.18], [0.176, 1.25],
  [0.172, 1.315], [0.168, 1.340], [0.152, 1.366], [0.124, 1.386], [0.086, 1.399], [0.052, 1.406],
]
function torsoRadius(y: number): number {
  if (y <= TORSO[0][1]) return TORSO[0][0]
  for (let i = 1; i < TORSO.length; i += 1) {
    if (y <= TORSO[i][1]) {
      const t = (y - TORSO[i - 1][1]) / (TORSO[i][1] - TORSO[i - 1][1])
      return TORSO[i - 1][0] + (TORSO[i][0] - TORSO[i - 1][0]) * t
    }
  }
  return TORSO[TORSO.length - 1][0]
}

type Outfit = 'tee' | 'shirt' | 'hoodie' | 'jacket' | 'kurta' | 'dress' | 'saree'

/**
 * Realistic low-poly person, baked into vertex-coloured meshes.
 * One person uses 6 draw calls (body, head, two arms, two legs) and one shared material.
 * Forward is +z. Base height is about 1.75 m before `scale`.
 */
export function buildPerson(seed: number, options?: PersonOptions): HumanRig {
  const r = makeRng(seed)
  const age = options?.age ?? 'adult'
  const woman = options?.woman ?? r() < 0.48
  const scale = options?.scale ?? (age === 'child' ? 0.61 + r() * 0.05 : age === 'teen' ? 0.90 + r() * 0.07 : age === 'elderly' ? 0.92 + r() * 0.04 : woman ? 0.93 + r() * 0.07 : 0.97 + r() * 0.07)
  const girth = age === 'child' ? 0.94 : age === 'teen' ? 0.90 + r() * 0.08 : age === 'elderly' ? 0.98 + r() * 0.14 : 0.93 + r() * 0.15
  const slim = age === 'teen' ? 0.95 : 1
  // x width and z depth scaling of the torso and hips
  const wx = (woman ? 0.93 : 1) * girth * slim
  const wz = (woman ? 0.97 : 1) * 0.68 * girth
  const shoulderBase = 0.168 * wx

  const skin = pick(SKIN, r)
  const skinShade = shade(skin, 0.84)
  const skinDeep = shade(skin, 0.58)
  const hairColor = age === 'elderly' ? pick(GRAY, r) : pick(HAIR, r)
  const hairShade = shade(hairColor, 0.78)
  const lipRaw = pick(woman ? ['#b3615a', '#c0726a', '#a3564f', '#c98a80'] : ['#a66058', '#9a5a50', '#8a5248'], r)
  const lipColor = new THREE.Color(skin).lerp(new THREE.Color(lipRaw), 0.55).getStyle()
  const lipDark = shade(lipColor, 0.76)
  const eyeIris = pick(['#3a2416', '#2f4b63', '#3f5b3a', '#1f1c1b', '#5b3a2a', '#4a6b7a'], r)
  const eyeWhite = '#f4f0e6'

  let outfit: Outfit
  if (age === 'child') {
    outfit = pick<Outfit>(['tee', 'hoodie', 'shirt'], r)
  } else if (woman) {
    const roll = r()
    outfit = age === 'elderly'
      ? (roll < 0.3 ? 'saree' : roll < 0.65 ? 'kurta' : roll < 0.85 ? 'dress' : 'tee')
      : (roll < 0.18 ? 'saree' : roll < 0.40 ? 'kurta' : roll < 0.58 ? 'dress' : roll < 0.76 ? 'tee' : roll < 0.9 ? 'shirt' : 'jacket')
  } else {
    const roll = r()
    outfit = roll < 0.28 ? 'tee' : roll < 0.55 ? 'shirt' : roll < 0.72 ? 'kurta' : roll < 0.86 ? 'hoodie' : 'jacket'
  }
  const shirtColor = outfit === 'saree' ? pick(['#b8324a', '#7a3040', '#2f5f6a', '#c26a2a', '#4c7440', '#5c3372', '#98343f'], r) : pick(SHIRT, r)
  const shirtDark = shade(shirtColor, 0.70)
  const shirtLight = shade(shirtColor, 1.14)
  const innerColor = pick(SHIRT, r)
  const pantsColor = pick(PANTS, r)
  const pantsDark = shade(pantsColor, 0.78)
  const shoeColor = pick(SHOES, r)
  const soleColor = pick(['#d9d4c7', '#3a3632', '#e8e4da', '#1f1c1a'], r)
  const sareeColor = pick(SAREE, r)
  const sareeDark = shade(sareeColor, 0.72)
  const sareeGold = '#d9b25a'
  const longSleeve = outfit === 'shirt' || outfit === 'jacket' || outfit === 'hoodie' || outfit === 'kurta'
  const shorts = age === 'child' && (outfit === 'tee' || outfit === 'hoodie') && r() < 0.6
  const leggings = outfit === 'dress' && r() < 0.45
  const sockColor = pick(['#ece7dc', '#2a2d33', '#d8d2c4', pantsDark], r)

  // Hair style is picked before the body so a headscarf can also drape over the shoulders.
  const hairStyle = (() => {
    const roll = r()
    if (age === 'elderly') {
      if (!woman && roll < 0.32) return 'bald'
      return woman ? (roll < 0.22 ? 'bun' : roll < 0.42 ? 'short' : roll < 0.62 ? 'bob' : 'long') : 'short'
    }
    if (age === 'child') {
      if (woman) return roll < 0.32 ? 'ponytail' : roll < 0.55 ? 'curly' : roll < 0.72 ? 'bob' : roll < 0.86 ? 'braid' : 'long'
      return roll < 0.30 ? 'curly' : roll < 0.46 ? 'fringe' : 'short'
    }
    if (woman) {
      if (roll < 0.09) return 'hijab'
      if (roll < 0.27) return 'long'
      if (roll < 0.42) return 'ponytail'
      if (roll < 0.54) return 'bun'
      if (roll < 0.64) return 'curly'
      if (roll < 0.74) return 'bob'
      if (roll < 0.80) return 'braid'
      if (roll < 0.85) return 'cap'
      if (roll < 0.92) return 'fringe'
      return 'short'
    }
    if (roll < 0.07) return 'beanie'
    if (roll < 0.20) return 'cap'
    if (roll < 0.32) return 'sidepart'
    if (roll < 0.43) return 'curly'
    if (roll < 0.47) return 'bald'
    if (roll < 0.60) return 'fringe'
    return 'short'
  })()
  const hijabCloth = hairStyle === 'hijab' ? pick(CLOTH, r) : ''
  const hijabShade = hijabCloth ? shade(hijabCloth, 0.80) : ''

  const root = new THREE.Group()
  const bodyParts: THREE.BufferGeometry[] = []
  // z of the front of the torso at height y
  const frontZ = (y: number): number => torsoRadius(y) * wz + (woman ? 0.004 : 0)

  // ---------- Torso ----------
  // Hips and trousers in one smooth shape
  bodyParts.push(part(lathe([[0.104, 0.790], [0.132, 0.825], [0.158, 0.870], [0.166, 0.935], [0.160, 1.00], [0.150, 1.035]], 20), pantsColor, { sx: wx * (woman ? 1.05 : 1), sz: wz * (woman ? 1.04 : 1.0) }))
  // Shirt torso from waist to neck (a slightly fuller chest line for women)
  const torsoProfile: [number, number][] = woman
    ? [[0.148, 0.975], [0.153, 1.00], [0.160, 1.09], [0.176, 1.20], [0.182, 1.25], [0.172, 1.315], [0.168, 1.340], [0.152, 1.366], [0.124, 1.386], [0.086, 1.399], [0.052, 1.406]]
    : TORSO
  bodyParts.push(part(lathe(torsoProfile, 22), shirtColor, { sx: wx, sz: wz }))
  // Neck: shaded at the base, lighter near the jaw
  bodyParts.push(part(new THREE.CylinderGeometry(0.052, 0.060, 0.09, 14), skinShade, { y: 1.415, z: 0.002 }))
  bodyParts.push(part(new THREE.CylinderGeometry(0.049, 0.054, 0.13, 14), skin, { y: 1.49, z: 0.004 }))
  // Trapezius slope from neck to shoulders
  for (const side of [-1, 1]) {
    bodyParts.push(part(new THREE.SphereGeometry(0.078, 12, 8), shirtColor, { x: side * 0.086 * wx, y: 1.372, z: -0.012, sx: 1.0, sy: 0.40, sz: 0.62 }))
  }
  if (hairStyle === 'hijab') {
    // Scarf drape around the neck and over the shoulders
    bodyParts.push(part(new THREE.CylinderGeometry(0.074, 0.165 * wx, 0.17, 18), hijabCloth, { y: 1.375, z: -0.008, sz: 0.74 }))
    bodyParts.push(part(new THREE.SphereGeometry(0.155, 16, 10), hijabShade, { y: 1.305, z: 0.016, sx: 1.02 * wx, sy: 0.40, sz: 0.66 * girth }))
  }
  // Necklace with a small pendant for some adults
  if (age !== 'child' && hairStyle !== 'hijab' && outfit !== 'hoodie' && outfit !== 'jacket' && r() < 0.34) {
    const chain = pick(['#e6c15a', '#d9b25a', '#f0e6c8', '#2a2420', '#c2262e'], r)
    bodyParts.push(part(new THREE.TorusGeometry(0.060, 0.0042, 5, 20), chain, { y: 1.392, z: 0.004, rx: Math.PI / 2 - 0.20 }))
    if (r() < 0.55) bodyParts.push(part(new THREE.SphereGeometry(0.0075, 8, 6), chain, { y: 1.366, z: frontZ(1.366) + 0.004, sz: 0.5 }))
  }

  // Outfit specific torso layers
  if (outfit === 'tee' || outfit === 'hoodie' || outfit === 'jacket') {
    // Shirt hem over the waistband
    bodyParts.push(part(new THREE.CylinderGeometry(0.154 * wx, 0.158 * wx, 0.09, 20), shirtColor, { y: 1.005, sx: 1, sz: wz }))
  }
  if (outfit === 'tee') {
    bodyParts.push(part(new THREE.TorusGeometry(0.052, 0.008, 6, 18), shirtDark, { y: 1.406, z: 0.004, rx: Math.PI / 2 }))
  }
  if (outfit === 'shirt' || outfit === 'jacket' || outfit === 'hoodie') {
    // Belt and buckle
    bodyParts.push(part(new THREE.CylinderGeometry(0.158 * wx, 0.156 * wx, 0.045, 20), '#2a211b', { y: 0.985, sz: 0.71 * girth }))
    bodyParts.push(part(new THREE.BoxGeometry(0.050, 0.036, 0.016), '#c9a855', { y: 0.985, z: frontZ(0.985) + 0.006 }))
  }
  if (outfit === 'shirt') {
    // Collar flaps, placket and buttons
    for (const side of [-1, 1]) {
      bodyParts.push(part(new THREE.BoxGeometry(0.040, 0.034, 0.010), shirtDark, { x: side * 0.027, y: 1.398, z: 0.046, rz: side * 0.55, rx: -0.34 }))
    }
    bodyParts.push(part(new THREE.BoxGeometry(0.018, 0.20, 0.012), shirtDark, { y: 1.29, z: frontZ(1.29) + 0.001 }))
    bodyParts.push(part(new THREE.BoxGeometry(0.018, 0.14, 0.012), shirtDark, { y: 1.13, z: frontZ(1.13) + 0.002, rx: 0.08 }))
    for (const y of [1.37, 1.32, 1.27, 1.20, 1.12]) bodyParts.push(part(new THREE.SphereGeometry(0.0075, 8, 6), '#e8e2d2', { y, z: frontZ(y) + 0.008 }))
    // Chest pocket
    bodyParts.push(part(new THREE.BoxGeometry(0.055, 0.058, 0.008), shirtLight, { x: -0.072 * wx, y: 1.255, z: frontZ(1.255) - 0.008, rz: 0.05 }))
  }
  if (outfit === 'jacket') {
    for (const side of [-1, 1]) {
      bodyParts.push(part(new THREE.BoxGeometry(0.088, 0.34, 0.03), shirtDark, { x: side * 0.086 * wx, y: 1.19, z: frontZ(1.19) - 0.010, ry: side * -0.26 }))
    }
    bodyParts.push(part(new THREE.BoxGeometry(0.050, 0.34, 0.014), innerColor, { y: 1.18, z: frontZ(1.18) + 0.002 }))
    bodyParts.push(part(new THREE.TorusGeometry(0.058, 0.026, 6, 16), shirtDark, { y: 1.404, z: -0.006, rx: Math.PI / 2 + 0.10, sx: 1.0, sy: 1.0 }))
  }
  if (outfit === 'hoodie') {
    // Hood roll behind the neck, front pocket and drawstrings
    bodyParts.push(part(new THREE.TorusGeometry(0.090, 0.034, 8, 16, Math.PI * 1.15), shirtDark, { y: 1.392, z: -0.026, rx: Math.PI / 2 + 0.35, rz: Math.PI * 0.425 }))
    bodyParts.push(part(new THREE.SphereGeometry(0.086, 12, 8), shirtDark, { y: 1.345, z: -0.080 * girth, sx: 1.25, sy: 0.55, sz: 0.55 }))
    bodyParts.push(part(new THREE.BoxGeometry(0.15, 0.080, 0.022), shirtDark, { y: 1.075, z: frontZ(1.075) - 0.002 }))
    for (const side of [-1, 1]) {
      bodyParts.push(part(new THREE.CylinderGeometry(0.0052, 0.0052, 0.09, 6), '#e8e0d0', { x: side * 0.03, y: 1.345, z: frontZ(1.345) + 0.004, rx: 0.22, rz: side * 0.12 }))
    }
  }
  if (outfit === 'kurta') {
    // Long tunic down to the knees with a short placket and collar band
    bodyParts.push(part(lathe([[0.188, 0.655], [0.190, 0.680], [0.180, 0.82], [0.170, 0.96], [0.160, 1.02], [0.163, 1.09], [0.174, 1.18], [0.182, 1.25], [0.174, 1.325], [0.160, 1.365], [0.120, 1.39], [0.080, 1.402]], 22), shirtColor, { sx: wx, sz: wz }))
    bodyParts.push(part(new THREE.CylinderGeometry(0.190 * wx, 0.191 * wx, 0.022, 22), shirtDark, { y: 0.662, sx: 1, sz: wz }))
    bodyParts.push(part(new THREE.SphereGeometry(0.046, 12, 10), skin, { y: 1.398, z: 0.050, sx: 0.72 * wx, sy: 0.8, sz: 0.42 }))
    bodyParts.push(part(new THREE.TorusGeometry(0.052, 0.008, 6, 18), shirtDark, { y: 1.406, z: 0.004, rx: Math.PI / 2 }))
    bodyParts.push(part(new THREE.BoxGeometry(0.016, 0.09, 0.012), shirtDark, { y: 1.35, z: 0.061, rx: -0.30 }))
    for (const side of [-1, 1]) {
      bodyParts.push(part(new THREE.BoxGeometry(0.011, 0.60, 0.012), shirtDark, { x: side * 0.112 * wx, y: 1.00, z: frontZ(1.00) + 0.002, rx: -0.04 }))
    }
  }
  if (outfit === 'dress') {
    // Fitted waist and flared skirt
    bodyParts.push(part(new THREE.CylinderGeometry(0.152 * wx, 0.242 * wx, 0.55, 24), shirtColor, { y: 0.755, sz: 0.86 * girth }))
    bodyParts.push(part(new THREE.CylinderGeometry(0.156 * wx, 0.154 * wx, 0.032, 20), shirtDark, { y: 1.028, sz: wz }))
    bodyParts.push(part(new THREE.TorusGeometry(0.052, 0.008, 6, 18), shirtDark, { y: 1.406, z: 0.004, rx: Math.PI / 2 }))
  }
  if (outfit === 'saree') {
    // Petticoat drape, pleats at the front, border, and the pallu over the left shoulder
    bodyParts.push(part(new THREE.CylinderGeometry(0.156 * wx, 0.206 * wx, 0.87, 24), sareeColor, { y: 0.615, sz: 0.80 * girth }))
    for (let i = 0; i < 4; i += 1) {
      bodyParts.push(part(new THREE.BoxGeometry(0.013, 0.70, 0.014), sareeDark, { x: (-0.036 + i * 0.024) * wx, y: 0.70, z: 0.146 * wx * (0.95 + girth * 0.05), rx: -0.02 }))
    }
    bodyParts.push(part(new THREE.CylinderGeometry(0.160 * wx, 0.166 * wx, 0.028, 24), sareeGold, { y: 0.194, sz: 0.80 * girth }))
    // Pallu across the chest from the right waist to the left shoulder
    bodyParts.push(part(new THREE.BoxGeometry(0.095, 0.50, 0.020), sareeColor, { x: 0.050 * wx, y: 1.155, z: frontZ(1.155) + 0.006, rz: 0.48, rx: -0.07 }))
    bodyParts.push(part(new THREE.BoxGeometry(0.014, 0.50, 0.023), sareeGold, { x: 0.090 * wx, y: 1.16, z: frontZ(1.16) + 0.007, rz: 0.48, rx: -0.07 }))
    // Pallu over the left shoulder and down the back
    bodyParts.push(part(new THREE.BoxGeometry(0.095, 0.62, 0.020), sareeColor, { x: -0.088 * wx, y: 1.075, z: -frontZ(1.2) - 0.004, rz: -0.06, rx: 0.05 }))
    bodyParts.push(part(new THREE.BoxGeometry(0.014, 0.62, 0.023), sareeGold, { x: -0.134 * wx, y: 1.075, z: -frontZ(1.2) - 0.005, rz: -0.06, rx: 0.05 }))
    bodyParts.push(part(new THREE.CapsuleGeometry(0.050, 0.085, 5, 10), sareeColor, { x: -0.108 * wx, y: 1.352, z: 0.0, rz: Math.PI / 2 - 0.25, sy: 0.55, sz: 1.10 }))
    // Blouse neckline
    bodyParts.push(part(new THREE.TorusGeometry(0.052, 0.008, 6, 18), shade(shirtColor, 0.75), { y: 1.406, z: 0.004, rx: Math.PI / 2 }))
  }

  // Backpack for some students and walkers
  const hasBackpack = (age === 'child' || age === 'teen' || age === 'adult') && outfit !== 'saree' && outfit !== 'dress' && r() < (age === 'teen' || age === 'child' ? 0.55 : 0.16)
  if (hasBackpack) {
    const bagColor = pick(['#2f4f80', '#7a3b3b', '#3f6a57', '#33383a', '#b06a2c', '#5c3372', '#4a5f8a'], r)
    bodyParts.push(part(new THREE.SphereGeometry(0.15, 14, 10), bagColor, { y: 1.21, z: -frontZ(1.21) - 0.025, sx: 0.92 * wx, sy: 1.25, sz: 0.62 }))
    bodyParts.push(part(new THREE.BoxGeometry(0.12 * wx, 0.075, 0.03), shade(bagColor, 0.78), { y: 1.10, z: -frontZ(1.21) - 0.115 }))
    for (const side of [-1, 1]) {
      bodyParts.push(part(new THREE.BoxGeometry(0.026, 0.20, 0.012), shade(bagColor, 0.86), { x: side * 0.098 * wx, y: 1.295, z: frontZ(1.295) - 0.035, rx: 0.05 }))
      bodyParts.push(part(new THREE.BoxGeometry(0.026, 0.24, 0.012), shade(bagColor, 0.86), { x: side * 0.098 * wx, y: 1.30, z: -frontZ(1.30) + 0.035, rx: -0.05 }))
    }
  }

  root.add(personMesh(bodyParts))

  // ---------- Head ----------
  const headParts: THREE.BufferGeometry[] = []
  // Head shape: cranium, face and jaw taper so the outline narrows to the chin
  headParts.push(part(new THREE.SphereGeometry(0.105, 20, 16), skin, { y: 0.035, z: -0.014, sx: 0.95, sy: 1.02, sz: 0.99 }))
  headParts.push(part(new THREE.SphereGeometry(0.088, 16, 12), skin, { y: -0.030, z: 0.020, sx: 0.86, sy: 0.98, sz: 0.86 }))
  headParts.push(part(new THREE.SphereGeometry(0.062, 16, 12), skin, { y: -0.088, z: 0.030, sx: 0.86, sy: 0.72, sz: 0.80 }))
  // Ears
  for (const side of [-1, 1]) {
    headParts.push(part(new THREE.SphereGeometry(0.019, 10, 8), skin, { x: side * 0.096, y: 0.010, z: -0.002, sx: 0.42, sy: 1.0, sz: 0.68 }))
    headParts.push(part(new THREE.SphereGeometry(0.010, 8, 6), skinShade, { x: side * 0.099, y: 0.010, z: 0.003, sx: 0.30, sy: 0.72, sz: 0.48 }))
  }
  // Earrings for some women
  if (woman && age !== 'child' && hairStyle !== 'hijab' && r() < 0.38) {
    const metal = pick(['#e6c15a', '#f0e6c8', '#d9a13c', '#e8e2d2', '#c2262e'], r)
    const drop = r() < 0.45
    for (const side of [-1, 1]) {
      headParts.push(part(new THREE.SphereGeometry(0.0072, 8, 6), metal, { x: side * 0.099, y: -0.012, z: 0.001, sz: 0.75 }))
      if (drop) headParts.push(part(new THREE.CapsuleGeometry(0.0036, 0.020, 3, 6), metal, { x: side * 0.099, y: -0.030, z: 0.001 }))
    }
  }
  // Nose pin for a few women
  if (woman && age !== 'child' && r() < 0.12) {
    headParts.push(part(new THREE.SphereGeometry(0.0026, 8, 6), pick(['#e6c15a', '#f0e6c8'], r), { x: 0.0112, y: -0.011, z: 0.1055 }))
  }
  // Eye sockets, eyes, lids and brows
  for (const side of [-1, 1]) {
    headParts.push(part(new THREE.SphereGeometry(0.0155, 12, 10), eyeWhite, { x: side * 0.038, y: 0.012, z: 0.082, sx: 1.15, sy: 0.86, sz: 0.62 }))
    headParts.push(part(new THREE.SphereGeometry(0.0078, 10, 8), eyeIris, { x: side * 0.038, y: 0.012, z: 0.091, sz: 0.55 }))
    headParts.push(part(new THREE.SphereGeometry(0.0038, 8, 6), '#0d0d0d', { x: side * 0.038, y: 0.012, z: 0.0945, sz: 0.5 }))
    headParts.push(part(new THREE.SphereGeometry(0.0015, 6, 4), '#ffffff', { x: side * 0.038 + 0.0022, y: 0.015, z: 0.0962, sz: 0.5 }))
    // Upper lid sits just over the top of the eye; lower lid is a subtle line
    headParts.push(part(new THREE.SphereGeometry(0.0165, 12, 8), shade(skin, 0.95), { x: side * 0.038, y: 0.0250, z: 0.082, sx: 1.16, sy: 0.30, sz: 0.60, rz: side * 0.08 }))
    headParts.push(part(new THREE.SphereGeometry(0.0152, 10, 6), skin, { x: side * 0.038, y: 0.0005, z: 0.083, sx: 1.14, sy: 0.24, sz: 0.55 }))
    if (age === 'elderly') {
      headParts.push(part(new THREE.SphereGeometry(0.013, 8, 6), skinShade, { x: side * 0.038, y: -0.001, z: 0.084, sx: 1.08, sy: 0.26, sz: 0.38 }))
    }
    // Eyebrows: main arch plus a thinner outer tail
    headParts.push(part(new THREE.CapsuleGeometry(0.0032, 0.019, 3, 6), hairColor, { x: side * 0.039, y: 0.045, z: 0.093, rz: side * (Math.PI / 2 - 0.10), rx: -0.18 }))
    headParts.push(part(new THREE.CapsuleGeometry(0.0024, 0.011, 3, 6), hairColor, { x: side * 0.054, y: 0.042, z: 0.088, rz: side * (Math.PI / 2 - 0.34), rx: -0.18 }))
  }
  // Nose: bridge, tip, wings and nostrils in skin tones
  headParts.push(part(new THREE.CapsuleGeometry(0.0068, 0.028, 4, 8), skin, { y: 0.008, z: 0.091, rx: -0.30 }))
  headParts.push(part(new THREE.SphereGeometry(0.0098, 12, 10), skin, { y: -0.013, z: 0.103, sx: 1.22, sy: 0.82, sz: 0.96 }))
  for (const side of [-1, 1]) {
    headParts.push(part(new THREE.SphereGeometry(0.0064, 10, 8), skin, { x: side * 0.0094, y: -0.019, z: 0.096, sx: 0.9, sy: 0.78, sz: 0.78 }))
    headParts.push(part(new THREE.SphereGeometry(0.0030, 8, 6), skinDeep, { x: side * 0.0068, y: -0.0240, z: 0.101, sx: 0.9, sy: 0.7, sz: 0.5 }))
  }
  // Mouth: upper lip, lower lip, line and soft smile corners
  const smile = r() < 0.72
  headParts.push(part(new THREE.SphereGeometry(0.0125, 12, 10), lipDark, { y: -0.0465, z: 0.090, sx: 1.50, sy: 0.24, sz: 0.42 }))
  headParts.push(part(new THREE.SphereGeometry(0.0135, 12, 10), lipColor, { y: -0.0543, z: 0.089, sx: 1.32, sy: 0.30, sz: 0.42 }))
  headParts.push(part(new THREE.BoxGeometry(smile ? 0.026 : 0.030, 0.0024, 0.006), '#4e2723', { y: -0.0505, z: 0.0955 }))
  for (const side of [-1, 1]) {
    headParts.push(part(new THREE.SphereGeometry(0.0030, 8, 6), lipDark, { x: side * (smile ? 0.0172 : 0.0162), y: smile ? -0.0480 : -0.0505, z: 0.089, sx: 1.0, sy: 0.7, sz: 0.6 }))
  }
  headParts.push(part(new THREE.SphereGeometry(0.010, 8, 6), shade(skin, 0.90), { y: -0.070, z: 0.082, sx: 1.20, sy: 0.20, sz: 0.36 }))

  // Hair, hats and head coverings
  let coveredHead = false
  const hairCap = hairStyle !== 'bald' && hairStyle !== 'hijab'
  if (hairCap) {
    // Top dome and the hair at the back and sides
    headParts.push(part(new THREE.SphereGeometry(0.116, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.36), hairColor, { y: 0.024, z: -0.006, sx: 0.97, sy: 1.03, sz: 1.03 }))
    headParts.push(part(new THREE.SphereGeometry(0.115, 18, 10, Math.PI, Math.PI, Math.PI * 0.14, Math.PI * 0.58), hairColor, { y: 0.016, z: -0.002, sx: 0.97, sy: 1.03, sz: 1.02 }))
  } else if (hairStyle === 'bald') {
    headParts.push(part(new THREE.SphereGeometry(0.115, 18, 10, Math.PI, Math.PI, Math.PI * 0.30, Math.PI * 0.42), hairColor, { y: 0.016, z: -0.002, sx: 0.97, sy: 1.03, sz: 1.02 }))
    for (const side of [-1, 1]) {
      headParts.push(part(new THREE.SphereGeometry(0.030, 10, 8), hairColor, { x: side * 0.098, y: 0.02, z: -0.02, sx: 0.35, sy: 0.9, sz: 0.8 }))
    }
  }
  if (hairStyle === 'short') {
    headParts.push(part(new THREE.SphereGeometry(0.046, 12, 8), hairColor, { x: 0.016, y: 0.092, z: 0.054, sx: 1.35, sy: 0.42, sz: 0.72, rx: 0.30, rz: -0.1 }))
    for (const side of [-1, 1]) headParts.push(part(new THREE.SphereGeometry(0.028, 10, 8), hairShade, { x: side * 0.095, y: 0.030, z: 0.010, sx: 0.34, sy: 0.80, sz: 0.78 }))
  } else if (hairStyle === 'fringe') {
    // Full top with a swept fringe over the forehead
    headParts.push(part(new THREE.SphereGeometry(0.108, 18, 10), hairColor, { y: 0.070, z: 0.020, sx: 1.0, sy: 0.56, sz: 1.0, rx: 0.22 }))
    headParts.push(part(new THREE.SphereGeometry(0.060, 12, 8), hairShade, { y: 0.048, z: 0.084, sx: 1.28, sy: 0.36, sz: 0.52, rx: 0.46, rz: -0.10 }))
    for (const side of [-1, 1]) headParts.push(part(new THREE.SphereGeometry(0.030, 10, 8), hairColor, { x: side * 0.096, y: 0.026, z: 0.008, sx: 0.34, sy: 0.86, sz: 0.80 }))
  } else if (hairStyle === 'bob') {
    // Chin-length bob: rounded back and side locks
    headParts.push(part(new THREE.SphereGeometry(0.115, 18, 10, Math.PI, Math.PI, Math.PI * 0.10, Math.PI * 0.70), hairColor, { y: 0.018, z: -0.002, sx: 0.99, sy: 1.05, sz: 1.04 }))
    for (const side of [-1, 1]) {
      headParts.push(part(new THREE.CapsuleGeometry(0.031, 0.075, 4, 8), hairShade, { x: side * 0.094, y: -0.022, z: 0.014, rz: side * 0.05, sx: 1.0, sz: 0.80 }))
      headParts.push(part(new THREE.SphereGeometry(0.030, 10, 8), hairColor, { x: side * 0.094, y: 0.032, z: 0.006, sx: 0.38, sy: 0.80, sz: 0.82 }))
    }
    headParts.push(part(new THREE.SphereGeometry(0.050, 12, 8), hairColor, { y: 0.094, z: 0.048, sx: 1.30, sy: 0.42, sz: 0.80, rx: 0.28 }))
  } else if (hairStyle === 'braid') {
    // Long plait down the back with a small tie
    for (let i = 0; i < 5; i += 1) {
      const t = i / 4
      headParts.push(part(new THREE.SphereGeometry(0.040 - t * 0.012, 10, 8), i % 2 ? hairColor : hairShade, { y: -0.050 - i * 0.078, z: -0.100 - Math.sin(t * Math.PI) * 0.024, sx: 0.96, sy: 1.16, sz: 0.88, rx: 0.10 }))
    }
    headParts.push(part(new THREE.TorusGeometry(0.018, 0.0075, 5, 12), pick(['#d9b25a', '#c2262e', '#2f6a94', '#4c7440'], r), { y: -0.372, z: -0.106, rx: Math.PI / 2 }))
    headParts.push(part(new THREE.SphereGeometry(0.050, 12, 8), hairColor, { y: 0.094, z: 0.046, sx: 1.30, sy: 0.42, sz: 0.80, rx: 0.28 }))
  } else if (hairStyle === 'sidepart') {
    headParts.push(part(new THREE.SphereGeometry(0.056, 14, 10), hairColor, { x: 0.030, y: 0.096, z: 0.042, sx: 1.30, sy: 0.44, sz: 0.86, rx: 0.26, rz: -0.16 }))
    headParts.push(part(new THREE.SphereGeometry(0.042, 12, 8), hairShade, { x: -0.032, y: 0.092, z: 0.048, sx: 0.86, sy: 0.38, sz: 0.80, rx: 0.26, rz: 0.14 }))
  } else if (hairStyle === 'curly') {
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2
      headParts.push(part(new THREE.SphereGeometry(0.042, 10, 8), i % 2 ? hairColor : hairShade, { x: Math.sin(a) * 0.076, y: 0.094 + (i % 3) * 0.016, z: Math.cos(a) * 0.074 - 0.012 }))
    }
    for (const side of [-1, 1]) {
      headParts.push(part(new THREE.SphereGeometry(0.040, 10, 8), hairShade, { x: side * 0.094, y: 0.046, z: -0.018 }))
      headParts.push(part(new THREE.SphereGeometry(0.034, 10, 8), hairShade, { x: side * 0.086, y: 0.004, z: -0.038 }))
    }
    headParts.push(part(new THREE.SphereGeometry(0.05, 12, 8), hairColor, { y: 0.075, z: 0.060, sx: 1.2, sy: 0.62, sz: 0.72 }))
  } else if (hairStyle === 'long') {
    headParts.push(part(new THREE.SphereGeometry(0.106, 16, 12), hairShade, { y: -0.040, z: -0.058, sx: 0.95, sy: 1.34, sz: 0.62 }))
    for (const side of [-1, 1]) {
      headParts.push(part(new THREE.CapsuleGeometry(0.012, 0.075, 4, 8), hairColor, { x: side * 0.091, y: -0.055, z: -0.026, rz: side * 0.05, sx: 1.0, sz: 0.70 }))
      headParts.push(part(new THREE.CapsuleGeometry(0.009, 0.055, 4, 8), hairColor, { x: side * 0.094, y: -0.018, z: 0.010, rz: side * 0.05, rx: -0.06, sz: 0.68 }))
    }
    headParts.push(part(new THREE.SphereGeometry(0.050, 12, 8), hairColor, { y: 0.094, z: 0.050, sx: 1.25, sy: 0.40, sz: 0.76, rx: 0.26 }))
  } else if (hairStyle === 'ponytail') {
    headParts.push(part(new THREE.SphereGeometry(0.090, 14, 10), hairColor, { y: 0.062, z: -0.048, sx: 0.95, sy: 0.78, sz: 0.86 }))
    headParts.push(part(new THREE.CapsuleGeometry(0.034, 0.18, 5, 8), hairShade, { y: -0.080, z: -0.112, rx: 0.32, sz: 0.8 }))
    headParts.push(part(new THREE.SphereGeometry(0.036, 10, 8), hairShade, { y: -0.030, z: -0.098 }))
    headParts.push(part(new THREE.SphereGeometry(0.046, 12, 8), hairColor, { x: 0.016, y: 0.092, z: 0.054, sx: 1.32, sy: 0.40, sz: 0.72, rx: 0.28, rz: -0.18 }))
  } else if (hairStyle === 'bun') {
    headParts.push(part(new THREE.SphereGeometry(0.050, 12, 10), hairShade, { y: 0.100, z: -0.086 }))
    headParts.push(part(new THREE.SphereGeometry(0.086, 14, 10), hairColor, { y: 0.058, z: -0.042, sx: 0.97, sy: 0.80, sz: 0.90 }))
    for (const side of [-1, 1]) {
      headParts.push(part(new THREE.CapsuleGeometry(0.020, 0.08, 4, 8), hairColor, { x: side * 0.094, y: 0.012, z: 0.018, rz: side * 0.06 }))
    }
  } else if (hairStyle === 'hijab') {
    coveredHead = true
    headParts.push(part(new THREE.SphereGeometry(0.117, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.46), hijabCloth, { y: 0.022, z: -0.004, sx: 0.98, sy: 1.05, sz: 1.03 }))
    headParts.push(part(new THREE.SphereGeometry(0.116, 20, 12, Math.PI, Math.PI, Math.PI * 0.28, Math.PI * 0.70), hijabCloth, { y: 0.018, z: 0.004, sx: 0.99, sy: 1.07, sz: 1.05 }))
    for (const side of [-1, 1]) {
      headParts.push(part(new THREE.CapsuleGeometry(0.028, 0.13, 4, 8), hijabShade, { x: side * 0.088, y: -0.062, z: 0.030, rz: side * 0.12 }))
    }
  } else if (hairStyle === 'cap') {
    const hat = pick(HAT, r)
    const backwards = r() < 0.22
    headParts.push(part(new THREE.SphereGeometry(0.118, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.43), hat, { y: 0.026, z: -0.004, sx: 0.98, sy: 1.02, sz: 1.02 }))
    headParts.push(part(new THREE.SphereGeometry(0.086, 16, 8), shade(hat, 0.80), backwards ? { y: 0.078, z: -0.096, sx: 0.82, sy: 0.070, sz: 0.92, rx: -0.24 } : { y: 0.075, z: 0.092, sx: 0.82, sy: 0.070, sz: 0.98, rx: 0.20 }))
  } else if (hairStyle === 'beanie') {
    const hat = pick(HAT, r)
    headParts.push(part(new THREE.CylinderGeometry(0.116, 0.122, 0.13, 20), hat, { y: 0.088, z: -0.004, sz: 1.02 }))
    headParts.push(part(new THREE.SphereGeometry(0.116, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.4), hat, { y: 0.128, z: -0.004, sx: 0.99, sy: 0.75, sz: 1.02 }))
    headParts.push(part(new THREE.TorusGeometry(0.119, 0.022, 6, 20), shade(hat, 1.18), { y: 0.036, z: -0.004, rx: Math.PI / 2, sz: 1.02 }))
  }

  // Headband for some women
  if (woman && (hairStyle === 'long' || hairStyle === 'ponytail' || hairStyle === 'bob' || hairStyle === 'braid' || hairStyle === 'curly') && r() < 0.24) {
    const band = pick(['#2a2420', '#c94f6a', '#2f6a94', '#e6b23c', '#4c7440', '#e8e2d2'], r)
    headParts.push(part(new THREE.TorusGeometry(0.110, 0.010, 6, 20, Math.PI), band, { y: 0.030, z: 0.008, rx: 0.14 }))
  }
  // Glasses, sometimes with tinted lenses
  const glassesChance = age === 'elderly' ? 0.6 : age === 'adult' ? 0.20 : age === 'teen' ? 0.14 : 0.06
  if (r() < glassesChance) {
    const frame = pick(['#2b2e30', '#3d3126', '#4a4f55', '#6b3f2a'], r)
    const shaded = age !== 'child' && age !== 'elderly' && r() < 0.28
    for (const side of [-1, 1]) {
      headParts.push(part(new THREE.TorusGeometry(0.0205, 0.0024, 5, 16), frame, { x: side * 0.040, y: 0.014, z: 0.098 }))
      if (shaded) headParts.push(part(new THREE.SphereGeometry(0.0186, 12, 8), pick(['#20242a', '#2f2a22', '#1d2b33', '#3a2a3a'], r), { x: side * 0.040, y: 0.014, z: 0.097, sx: 1.0, sy: 0.86, sz: 0.22 }))
      headParts.push(part(new THREE.BoxGeometry(0.0026, 0.0032, 0.085), frame, { x: side * 0.062, y: 0.020, z: 0.052 }))
    }
    headParts.push(part(new THREE.BoxGeometry(0.020, 0.0030, 0.0030), frame, { y: 0.020, z: 0.100 }))
  }

  // Bindi for some married women
  if (woman && age !== 'child' && age !== 'teen' && !coveredHead && r() < 0.28) {
    headParts.push(part(new THREE.SphereGeometry(0.0046, 8, 6), '#c2262e', { y: 0.058, z: 0.100, sz: 0.4 }))
  }

  // Facial hair
  if (!woman && age !== 'child') {
    const facial = r()
    const hasStache = facial < (age === 'teen' ? 0.12 : 0.38)
    const hasBeard = age !== 'teen' && facial > 0.62 && facial < 0.86
    if (hasStache) {
      for (const side of [-1, 1]) {
        headParts.push(part(new THREE.CapsuleGeometry(0.0038, 0.012, 3, 6), hairColor, { x: side * 0.0080, y: -0.0405, z: 0.093, rz: side * (Math.PI / 2 - 0.25), rx: -0.25 }))
      }
    }
    if (hasBeard) {
      for (const side of [-1, 1]) {
        headParts.push(part(new THREE.CapsuleGeometry(0.013, 0.065, 4, 8), hairColor, { x: side * 0.056, y: -0.076, z: 0.042, rz: side * -1.05, rx: 0.10 }))
      }
      headParts.push(part(new THREE.SphereGeometry(0.038, 12, 8), hairColor, { y: -0.108, z: 0.056, sx: 1.05, sy: 0.82, sz: 0.70 }))
      headParts.push(part(new THREE.SphereGeometry(0.024, 10, 8), hairColor, { x: -0.046, y: -0.088, z: 0.050, sx: 0.85, sy: 0.8, sz: 0.62 }))
      headParts.push(part(new THREE.SphereGeometry(0.024, 10, 8), hairColor, { x: 0.046, y: -0.088, z: 0.050, sx: 0.85, sy: 0.8, sz: 0.62 }))
    }
  }

  const head = new THREE.Group()
  head.name = 'head'
  head.position.y = 1.585
  head.rotation.x = 0.03
  head.add(personMesh(headParts))
  if (age === 'child') {
    head.scale.setScalar(1.22)
    head.position.y = 1.55
  } else if (woman) {
    head.scale.setScalar(0.96)
  }
  root.add(head)

  // ---------- Arms ----------
  const armLong: [number, number][] = [
    [0.028, -0.535], [0.034, -0.505], [0.040, -0.42], [0.044, -0.34], [0.046, -0.30],
    [0.050, -0.24], [0.053, -0.14], [0.055, -0.06], [0.048, 0.005], [0.028, 0.034],
  ]
  const armSkin: [number, number][] = [
    [0.027, -0.545], [0.033, -0.505], [0.039, -0.42], [0.043, -0.34], [0.045, -0.30],
    [0.048, -0.20], [0.050, -0.10], [0.050, -0.04], [0.036, 0.02],
  ]
  const sleeveShort: [number, number][] = [
    [0.059, -0.145], [0.060, -0.11], [0.058, -0.05], [0.052, 0.005], [0.030, 0.034],
  ]
  const makeArm = (side: number): THREE.BufferGeometry[] => {
    const parts: THREE.BufferGeometry[] = []
    if (longSleeve) {
      parts.push(part(lathe(armLong, 12), shirtColor))
      if (outfit === 'shirt' || outfit === 'jacket') {
        parts.push(part(new THREE.CylinderGeometry(0.034, 0.036, 0.035, 12), shirtDark, { y: -0.520 }))
      }
    } else {
      parts.push(part(lathe(sleeveShort, 12), shirtColor))
      parts.push(part(lathe(armSkin, 12), skin))
    }
    // Wrist, palm, fingers and thumb
    parts.push(part(new THREE.CylinderGeometry(0.026, 0.030, 0.045, 10), skin, { y: -0.552 }))
    // Bangles or a wrist watch on the left wrist
    if (side === -1 && woman && age !== 'child' && r() < 0.40) {
      const bangle = pick(['#d9b25a', '#c2262e', '#2f8a7a', '#e6c15a', '#8a5a3c', '#e8e2d2'], r)
      const count = r() < 0.45 ? 2 : 1
      for (let b = 0; b < count; b += 1) parts.push(part(new THREE.TorusGeometry(0.0315, 0.0046, 5, 14), bangle, { y: -0.544 - b * 0.014, rx: Math.PI / 2 }))
    } else if (side === -1 && r() < 0.30) {
      const strap = pick(['#2a2420', '#3a2f28', '#1f2329', '#4a3a2a'], r)
      parts.push(part(new THREE.CylinderGeometry(0.0305, 0.0320, 0.022, 12), strap, { y: -0.548 }))
      parts.push(part(new THREE.BoxGeometry(0.032, 0.034, 0.010), pick(['#e8e2d2', '#c9c4b8', '#2a2f36'], r), { y: -0.548, z: 0.031 }))
    }
    parts.push(part(new THREE.SphereGeometry(0.035, 10, 8), skin, { y: -0.600, z: 0.006, sx: 0.80, sy: 1.16, sz: 0.52 }))
    for (let f = 0; f < 4; f += 1) {
      const fx = -0.020 + f * 0.0135
      const len = 0.038 - Math.abs(f - 1.2) * 0.004
      parts.push(part(new THREE.CapsuleGeometry(0.0082, len, 3, 6), skin, { x: fx, y: -0.625 - len * 0.30, z: 0.006, rx: 0.06, sz: 0.85 }))
    }
    parts.push(part(new THREE.CapsuleGeometry(0.011, 0.028, 3, 6), skin, { x: side * -0.033, y: -0.592, z: 0.024, rz: side * 0.62, rx: 0.1 }))
    return parts
  }

  const armL = new THREE.Group()
  const armR = new THREE.Group()
  armL.name = 'arm-l'
  armR.name = 'arm-r'
  armL.position.set(-shoulderBase, 1.332, 0)
  armR.position.set(shoulderBase, 1.332, 0)
  // Arms hang slightly away from the body, not straight down
  armL.rotation.z = -0.09
  armR.rotation.z = 0.09
  armL.add(personMesh(makeArm(-1)))
  armR.add(personMesh(makeArm(1)))

  // ---------- Legs ----------
  const legTrouser: [number, number][] = [
    [0.048, -0.800], [0.050, -0.750], [0.060, -0.660], [0.066, -0.560], [0.066, -0.470],
    [0.063, -0.420], [0.070, -0.360], [0.078, -0.240], [0.084, -0.120], [0.088, -0.040], [0.082, 0.020],
  ]
  const legBare: [number, number][] = [
    [0.045, -0.800], [0.047, -0.750], [0.056, -0.660], [0.062, -0.560], [0.062, -0.470],
    [0.060, -0.420], [0.067, -0.360], [0.074, -0.240], [0.080, -0.120], [0.083, -0.040], [0.078, 0.020],
  ]
  const shortsLeg: [number, number][] = [
    [0.0, -0.350], [0.093, -0.350], [0.092, -0.300], [0.088, -0.180], [0.086, -0.080], [0.082, 0.020],
  ]
  const makeLeg = (side: number): THREE.BufferGeometry[] => {
    const parts: THREE.BufferGeometry[] = []
    const bare = (outfit === 'dress' || outfit === 'saree') && !leggings
    if (shorts) {
      parts.push(part(lathe(legBare, 12), skin))
      parts.push(part(lathe(shortsLeg, 14), pantsColor))
      parts.push(part(new THREE.CylinderGeometry(0.049, 0.053, 0.06, 12), sockColor, { y: -0.798 }))
    } else {
      parts.push(part(lathe(bare ? legBare : legTrouser, 14), bare ? skin : pantsColor))
      if (bare) parts.push(part(new THREE.CylinderGeometry(0.049, 0.053, 0.06, 12), sockColor, { y: -0.798 }))
    }
    // Rounded shoe: heel, toe, sole and lace
    parts.push(part(new THREE.SphereGeometry(0.052, 12, 8), shoeColor, { x: side * 0.006, y: -0.838, z: 0.004, sx: 0.92, sy: 0.92, sz: 1.10 }))
    parts.push(part(new THREE.SphereGeometry(0.048, 12, 8), shoeColor, { x: side * 0.010, y: -0.846, z: 0.072, sx: 1.0, sy: 0.72, sz: 1.62 }))
    parts.push(part(new THREE.BoxGeometry(0.094, 0.022, 0.225), soleColor, { x: side * 0.009, y: -0.870, z: 0.036 }))
    parts.push(part(new THREE.BoxGeometry(0.058, 0.012, 0.030), shade(shoeColor, 1.35), { x: side * 0.010, y: -0.814, z: 0.070, rx: -0.30 }))
    return parts
  }

  const legL = new THREE.Group()
  const legR = new THREE.Group()
  legL.name = 'leg-l'
  legR.name = 'leg-r'
  const hipX = 0.095 * wx
  legL.position.set(-hipX, 0.88, 0)
  legR.position.set(hipX, 0.88, 0)
  legL.add(personMesh(makeLeg(-1)))
  legR.add(personMesh(makeLeg(1)))

  if (options?.static === true) {
    // Static people (children held by a shopper): bake every part into one mesh.
    root.add(armL, armR, legL, legR, head)
    root.updateMatrixWorld(true)
    const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert()
    const all: THREE.BufferGeometry[] = []
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry) return
      const geo = mesh.geometry.clone()
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld))
      all.push(geo)
      mesh.geometry.dispose()
    })
    for (const child of [...root.children]) root.remove(child)
    root.add(personMesh(all))
    root.scale.setScalar(scale)
    return { root, legL, legR, armL, armR, head }
  }

  root.add(armL, armR, legL, legR)
  root.scale.setScalar(scale)
  return { root, legL, legR, armL, armR, head }
}

/** City pedestrian: same detailed person as everyone else. */
export function buildHuman(seed: number, options?: { woman?: boolean; scale?: number; age?: PersonAge }): HumanRig {
  return buildPerson(seed, options)
}

/** Streamed town pedestrian. Kept as a separate export for existing callers. */
export function buildTownHuman(seed: number, options?: { woman?: boolean; scale?: number; age?: PersonAge }): HumanRig {
  return buildPerson(seed, options)
}
