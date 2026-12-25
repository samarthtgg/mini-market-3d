import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { ShopperProfile } from './customer-ai'

export type ShopperModel = { root: THREE.Group; basket: THREE.Group; arms: THREE.Group[]; legs: THREE.Group[]; head: THREE.Group; child?: THREE.Group }

/**
 * Detailed low-poly shoppers, baked into a few vertex-coloured meshes.
 * Static body parts are merged, so each shopper costs about eight draw calls instead of sixty.
 * Built looks are cached as templates and cloned, so spawning a shopper allocates no geometry
 * and needs no GPU upload.
 */
type Xf = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }
type Paint = string | THREE.Color

const SKIN_TONES = ['#6d422c', '#855437', '#9f6746', '#b37a55', '#c68f68', '#d5a37d', '#8a5a3e', '#5e3927']
const HAIR_TONES = ['#1b1715', '#2a201c', '#3d2a1f', '#573b28', '#6f4a2c', '#95806a', '#141317', '#48342a']
const SHIRT_TONES = ['#1f6a60', '#5c3372', '#c26a2a', '#2f4f80', '#98343f', '#4c7440', '#8b5d2c', '#2f7480', '#b04a22', '#57437a', '#3f6a57', '#9c6a4c', '#d7d2c4', '#e6b23c', '#31556b', '#7a3040']
const PANTS_TONES = ['#2c3747', '#3d3a30', '#25313a', '#544435', '#35364a', '#28322d', '#4a4f63', '#5b4636']

const SHOPPER_MATERIAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: 0 })
const colorCache = new Map<string, THREE.Color>()
function paint(value: Paint): THREE.Color {
  if (value instanceof THREE.Color) return value
  let cached = colorCache.get(value)
  if (!cached) { cached = new THREE.Color(value); colorCache.set(value, cached) }
  return cached
}

const scratchMatrix = new THREE.Matrix4()
const scratchPos = new THREE.Vector3()
const scratchQuat = new THREE.Quaternion()
const scratchEuler = new THREE.Euler()
const scratchScale = new THREE.Vector3()

/** Transform a primitive like a mesh would and give every vertex its paint colour. */
function part(geometry: THREE.BufferGeometry, color: Paint, t: Xf = {}): THREE.BufferGeometry {
  scratchPos.set(t.x ?? 0, t.y ?? 0, t.z ?? 0)
  scratchEuler.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0)
  scratchQuat.setFromEuler(scratchEuler)
  scratchScale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1)
  scratchMatrix.compose(scratchPos, scratchQuat, scratchScale)
  geometry.applyMatrix4(scratchMatrix)
  const c = paint(color)
  const count = geometry.attributes.position.count
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) { data[i * 3] = c.r; data[i * 3 + 1] = c.g; data[i * 3 + 2] = c.b }
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3))
  return geometry
}

function finish(list: THREE.BufferGeometry[]): THREE.Mesh {
  const merged = mergeGeometries(list, false) ?? new THREE.BufferGeometry()
  for (const source of list) source.dispose()
  const mesh = new THREE.Mesh(merged, SHOPPER_MATERIAL)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function hashKey(key: string): number {
  let hash = 2166136261
  for (let i = 0; i < key.length; i += 1) { hash ^= key.charCodeAt(i); hash = Math.imul(hash, 16777619) }
  return hash >>> 0
}

function makeRandom(seed: number): () => number {
  let value = seed >>> 0
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296 }
}

function buildTemplate(profile: ShopperProfile, key: string): ShopperModel {
  const random = makeRandom(hashKey(key))
  const pick = <T,>(list: T[]): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))]
  const shade = (color: string, factor: number): string => new THREE.Color(color).multiplyScalar(factor).getStyle()

  const root = new THREE.Group()
  const height = profile.ageGroup === 'elderly' ? .94 : profile.ageGroup === 'teen' ? .91 : profile.ageGroup === 'parent' ? .99 : 1 + random() * .07
  const skinColor = pick(SKIN_TONES)
  const hairColor = profile.ageGroup === 'elderly' ? pick(['#b9b5aa', '#d0ccc0', '#9d9a92']) : pick(HAIR_TONES)
  const shirtColor = pick(SHIRT_TONES)
  const pantsColor = pick(PANTS_TONES)
  const skinShade = shade(skinColor, .82)
  const shirtDark = shade(shirtColor, .72)
  const beltColor = '#2e231b'
  const buckle = '#d4b25a'
  const eyeWhite = '#f6f3ea'
  const irisColor = pick(['#3a2416', '#2f4b63', '#3f5b3a', '#1f1c1b'])
  const pupilColor = '#101010'
  const lipColor = pick(['#8c4a44', '#a25c54', '#7b3d3c'])
  const shoeColor = pick(['#2a2420', '#332b25', '#1f2329', '#40342b'])
  const soleColor = '#d9d4c7'

  // Body: torso, shoulders, placket, buttons, collar, belt, hips and neck.
  const body: THREE.BufferGeometry[] = []
  const torso = new THREE.CapsuleGeometry(.245, .40, 6, 14)
  body.push(part(torso, shirtColor, { y: 1.03 * height, sy: height, sz: .78 }))
  body.push(part(new THREE.SphereGeometry(.265, 16, 10), shirtColor, { y: 1.24 * height, sx: 1.05, sy: .45, sz: .78 }))
  body.push(part(new THREE.BoxGeometry(.035, .36, .02), shirtDark, { y: 1.06 * height, z: .196, sz: .9 }))
  for (const y of [1.18, 1.08, .98]) body.push(part(new THREE.SphereGeometry(.017, 8, 6), shirtDark, { y: y * height, z: .207 }))
  body.push(part(new THREE.TorusGeometry(.105, .028, 6, 14, Math.PI * 1.25), shirtDark, { y: 1.33 * height, z: .015, rx: Math.PI / 2 + .28, rz: Math.PI * .875 }))
  body.push(part(new THREE.CylinderGeometry(.238, .238, .055, 16), beltColor, { y: .82 * height, sz: .78 }))
  body.push(part(new THREE.BoxGeometry(.06, .045, .02), buckle, { y: .82 * height, z: .19 }))
  body.push(part(new THREE.SphereGeometry(.24, 14, 10), pantsColor, { y: .78 * height, sx: 1.02, sy: .62, sz: .8 }))
  body.push(part(new THREE.CylinderGeometry(.075, .09, .13, 12), skinColor, { y: 1.36 * height }))
  root.add(finish(body))

  // Head with face, ears, nose, mouth, eyes, brows and hair (or glasses, beard, beanie).
  const headParts: THREE.BufferGeometry[] = []
  headParts.push(part(new THREE.SphereGeometry(.222, 20, 16), skinColor, { y: .12, sx: .94, sy: 1.06, sz: .96 }))
  headParts.push(part(new THREE.SphereGeometry(.16, 14, 10), skinColor, { y: .02, z: .03, sx: 1.02, sy: .8, sz: .92 }))
  for (const side of [-1, 1]) headParts.push(part(new THREE.SphereGeometry(.042, 8, 8), skinShade, { x: side * .213, y: .115, z: -.01, sx: .55, sz: .8 }))
  headParts.push(part(new THREE.SphereGeometry(.032, 8, 8), skinShade, { y: .095, z: .222 }))
  headParts.push(part(new THREE.CapsuleGeometry(.018, .045, 3, 6), skinColor, { y: .125, z: .213 }))
  headParts.push(part(new THREE.BoxGeometry(.082, .018, .02), lipColor, { y: .032, z: .203, rx: .08 }))
  for (const side of [-1, 1]) {
    headParts.push(part(new THREE.SphereGeometry(.046, 10, 8), eyeWhite, { x: side * .082, y: .145, z: .182, sy: .82, sz: .55 }))
    headParts.push(part(new THREE.SphereGeometry(.024, 8, 8), irisColor, { x: side * .082, y: .145, z: .204 }))
    headParts.push(part(new THREE.SphereGeometry(.011, 6, 6), pupilColor, { x: side * .082, y: .145, z: .222 }))
    headParts.push(part(new THREE.BoxGeometry(.076, .014, .02), hairColor, { x: side * .082, y: .203, z: .195, rz: side * -.12 }))
  }
  const style = profile.ageGroup === 'elderly' ? pick([0, 0, 1, 2]) : pick([0, 1, 2, 2, 3, 3, 4])
  headParts.push(part(new THREE.SphereGeometry(.232, 18, 12), hairColor, { y: .195, z: -.012, sx: .97, sy: .62 }))
  headParts.push(part(new THREE.BoxGeometry(.30, .075, .05), hairColor, { y: .235, z: .178, rx: -.28 }))
  if (style === 1) {
    headParts.push(part(new THREE.SphereGeometry(.095, 12, 10), hairColor, { y: .34, z: -.12 }))
    for (const side of [-1, 1]) headParts.push(part(new THREE.BoxGeometry(.035, .16, .08), hairColor, { x: side * .21, y: .15, z: -.03 }))
  } else if (style === 2) {
    headParts.push(part(new THREE.CapsuleGeometry(.16, .32, 4, 12), hairColor, { y: -.03, z: -.14, sx: 1.03, sz: .55 }))
    for (const side of [-1, 1]) headParts.push(part(new THREE.CapsuleGeometry(.05, .28, 4, 8), hairColor, { x: side * .2, y: -.03, z: .02 }))
  } else if (style === 3) {
    for (let i = 0; i < 5; i += 1) headParts.push(part(new THREE.SphereGeometry(.075, 10, 8), hairColor, { x: (i - 2) * .085, y: .27 + (i % 2) * .035, z: -.03 - (i % 2) * .05 }))
    for (const side of [-1, 1]) headParts.push(part(new THREE.SphereGeometry(.075, 10, 8), hairColor, { x: side * .18, y: .19, z: -.1 }))
  } else if (style === 4) {
    const beanieColor = pick(['#b3402f', '#2e5b7a', '#3a6e4a', '#d1a13a'])
    headParts.push(part(new THREE.CylinderGeometry(.225, .238, .16, 18), beanieColor, { y: .29, z: -.005 }))
    headParts.push(part(new THREE.TorusGeometry(.228, .032, 6, 20), '#efe7d6', { y: .225, z: -.005, rx: Math.PI / 2 }))
  }
  if (profile.ageGroup === 'elderly') {
    for (const side of [-1, 1]) headParts.push(part(new THREE.TorusGeometry(.058, .008, 5, 14), '#33383a', { x: side * .082, y: .145, z: .212 }))
    headParts.push(part(new THREE.BoxGeometry(.06, .01, .012), '#33383a', { y: .145, z: .215 }))
  } else if (profile.personality === 'regular' && random() < .35) {
    headParts.push(part(new THREE.SphereGeometry(.105, 12, 8), hairColor, { y: .005, z: .12, sx: 1.15, sy: .62, sz: .72 }))
  }
  const head = new THREE.Group()
  head.name = 'head'
  head.position.y = 1.44 * height
  head.rotation.x = .02
  head.add(finish(headParts))
  root.add(head)

  // Arms with sleeve, forearm, hand and thumb on shoulder pivots.
  const arms: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const parts: THREE.BufferGeometry[] = []
    parts.push(part(new THREE.SphereGeometry(.095, 10, 8), shirtColor))
    parts.push(part(new THREE.CapsuleGeometry(.07, .22, 4, 9), shirtColor, { x: side * .015, y: -.16, rz: side * .06 }))
    parts.push(part(new THREE.CapsuleGeometry(.058, .19, 4, 8), skinColor, { y: -.41, z: .015 }))
    parts.push(part(new THREE.SphereGeometry(.07, 10, 8), skinColor, { y: -.55, z: .03, sx: .9, sy: 1.1, sz: .82 }))
    parts.push(part(new THREE.SphereGeometry(.03, 6, 6), skinColor, { x: side * -.045, y: -.5, z: .065 }))
    const arm = new THREE.Group()
    arm.name = side < 0 ? 'arm-l' : 'arm-r'
    arm.position.set(side * .305, 1.21 * height, 0)
    arm.add(finish(parts))
    root.add(arm)
    arms.push(arm)
  }

  // Legs with trousers, sock, shoe and sole on hip pivots.
  const legs: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const parts: THREE.BufferGeometry[] = []
    parts.push(part(new THREE.CapsuleGeometry(.105, .26, 4, 10), pantsColor, { y: -.18 }))
    parts.push(part(new THREE.CapsuleGeometry(.088, .28, 4, 9), pantsColor, { y: -.5 }))
    parts.push(part(new THREE.CylinderGeometry(.07, .07, .05, 10), shirtColor, { y: -.72 }))
    parts.push(part(new THREE.BoxGeometry(.15, .085, .26), shoeColor, { y: -.8, z: .055 }))
    parts.push(part(new THREE.BoxGeometry(.158, .028, .275), soleColor, { y: -.852, z: .055 }))
    const leg = new THREE.Group()
    leg.name = side < 0 ? 'leg-l' : 'leg-r'
    leg.position.set(side * .135, .86 * height, 0)
    leg.add(finish(parts))
    root.add(leg)
    legs.push(leg)
  }

  if (profile.personality === 'premium') {
    const scarf = finish([part(new THREE.TorusGeometry(.185, .04, 7, 16), pick(['#c9a14e', '#a33a3a', '#2f5f88']), { y: 1.31 * height, z: .01, rx: Math.PI / 2 })])
    root.add(scarf)
  }
  if (profile.personality === 'budget' || profile.personality === 'elderly') {
    const tote = new THREE.Group()
    tote.position.set(-.34, .86, -.02)
    tote.add(finish([
      part(new THREE.BoxGeometry(.26, .3, .13), pick(['#8a6a4a', '#5d6e58', '#7a4a40']), { y: -.12 }),
      part(new THREE.TorusGeometry(.11, .015, 5, 12, Math.PI), '#4d3a2a', { y: .04, rz: Math.PI }),
    ]))
    root.add(tote)
  }

  // Woven shopping basket with a raised handle.
  const wicker = pick(['#c56d37', '#a95b31', '#b9773f'])
  const wickerDark = '#8f4a26'
  const basketParts: THREE.BufferGeometry[] = []
  basketParts.push(part(new THREE.BoxGeometry(.43, .05, .34), wickerDark, { y: .075 }))
  for (const z of [-.155, .155]) basketParts.push(part(new THREE.BoxGeometry(.43, .07, .032), wicker, { y: .29, z }))
  for (const x of [-.2, .2]) basketParts.push(part(new THREE.BoxGeometry(.032, .28, .34), wicker, { x, y: .17 }))
  for (let i = 0; i < 5; i += 1) for (const z of [-.155, .155]) basketParts.push(part(new THREE.BoxGeometry(.026, .26, .014), wickerDark, { x: -.17 + i * .085, y: .17, z: z > 0 ? .168 : -.168 }))
  for (const x of [-.11, 0, .11]) basketParts.push(part(new THREE.TorusGeometry(.105, .014, 6, 12, Math.PI), wickerDark, { x, y: .33, ry: Math.PI / 2 }))
  const basket = new THREE.Group()
  basket.name = 'basket'
  basket.position.set(.42, .56, .15)
  basket.add(finish(basketParts))
  root.add(basket)

  let child: THREE.Group | undefined
  if (profile.hasChild) {
    child = new THREE.Group()
    child.name = 'child'
    child.position.set(-.48, 0, -.18)
    const kidSkin = pick(SKIN_TONES)
    const kidShirt = pick(['#e9a54b', '#6aa8cc', '#d76b75', '#87a858', '#f0d06a'])
    const kidPants = pick(PANTS_TONES)
    const kidHair = pick(HAIR_TONES)
    const kidParts: THREE.BufferGeometry[] = []
    kidParts.push(part(new THREE.CapsuleGeometry(.135, .22, 4, 10), kidShirt, { y: .5, sz: .8 }))
    kidParts.push(part(new THREE.CylinderGeometry(.045, .05, .07, 8), kidSkin, { y: .68 }))
    kidParts.push(part(new THREE.SphereGeometry(.14, 14, 12), kidSkin, { y: .8 }))
    for (const side of [-1, 1]) {
      kidParts.push(part(new THREE.SphereGeometry(.022, 6, 6), eyeWhite, { x: side * .05, y: .815, z: .118 }))
      kidParts.push(part(new THREE.SphereGeometry(.012, 6, 6), pupilColor, { x: side * .05, y: .815, z: .133 }))
    }
    kidParts.push(part(new THREE.SphereGeometry(.145, 12, 9), kidHair, { y: .885, z: -.012, sy: .66 }))
    for (const side of [-1, 1]) {
      kidParts.push(part(new THREE.CapsuleGeometry(.04, .18, 3, 6), kidShirt, { x: side * .165, y: .49, rz: side * .16 }))
      kidParts.push(part(new THREE.CapsuleGeometry(.055, .22, 3, 7), kidPants, { x: side * .075, y: .17 }))
      kidParts.push(part(new THREE.BoxGeometry(.09, .055, .16), shoeColor, { x: side * .075, y: .03, z: .03 }))
    }
    child.add(finish(kidParts))
    root.add(child)
  }

  return { root, basket, arms, legs, head, child }
}

const templateCache = new Map<string, ShopperModel>()
let lookSequence = 0
const MAX_TEMPLATES = 32

function cloneModel(template: ShopperModel): ShopperModel {
  const root = template.root.clone(true)
  const head = root.getObjectByName('head') as THREE.Group
  const basket = root.getObjectByName('basket') as THREE.Group
  const arms = [root.getObjectByName('arm-l') as THREE.Group, root.getObjectByName('arm-r') as THREE.Group]
  const legs = [root.getObjectByName('leg-l') as THREE.Group, root.getObjectByName('leg-r') as THREE.Group]
  const child = root.getObjectByName('child') as THREE.Group | undefined
  return { root, basket, arms, legs, head, child }
}

export function buildShopperModel(profile: ShopperProfile): ShopperModel {
  const variant = lookSequence++ % 24
  const key = `${profile.ageGroup}|${profile.personality}|${profile.hasChild ? 1 : 0}|${variant}`
  let template = templateCache.get(key)
  if (!template) {
    if (templateCache.size >= MAX_TEMPLATES) templateCache.delete(templateCache.keys().next().value as string)
    template = buildTemplate(profile, key)
    templateCache.set(key, template)
  }
  return cloneModel(template)
}
