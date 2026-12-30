import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { ShopperProfile } from './customer-ai'
import { buildPerson } from './human'

export type ShopperModel = { root: THREE.Group; basket: THREE.Group; arms: THREE.Group[]; legs: THREE.Group[]; head: THREE.Group; child?: THREE.Group }

/**
 * Shoppers use the same detailed person builder as the town and city people, plus a basket,
 * a scarf or tote bag, and sometimes a child. Looks are cached as templates and cloned, so
 * spawning a shopper allocates no geometry and needs no GPU upload.
 */
type Xf = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }

const SHOPPER_MATERIAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: 0 })
const colorCache = new Map<string, THREE.Color>()
function paint(value: string): THREE.Color {
  let cached = colorCache.get(value)
  if (!cached) { cached = new THREE.Color(value); colorCache.set(value, cached) }
  return cached
}

function shadeHex(value: string, factor: number): string {
  return new THREE.Color(value).multiplyScalar(factor).getStyle()
}

const scratchMatrix = new THREE.Matrix4()
const scratchPos = new THREE.Vector3()
const scratchQuat = new THREE.Quaternion()
const scratchEuler = new THREE.Euler()
const scratchScale = new THREE.Vector3()

function part(geometry: THREE.BufferGeometry, color: string, t: Xf = {}): THREE.BufferGeometry {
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

  const isElderly = profile.personality === 'elderly' || profile.ageGroup === 'elderly'
  const isTeen = profile.ageGroup === 'teen'
  const woman = random() < .52
  const height = isElderly ? .94 : isTeen ? .92 : profile.ageGroup === 'parent' ? .99 : .97 + random() * .05
  const person = buildPerson(hashKey(key + '|person'), {
    woman,
    scale: height,
    age: isElderly ? 'elderly' : isTeen ? 'teen' : 'adult',
  })
  const root = person.root
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true }
  })

  const pickColor = <T,>(list: T[]): T => pick(list)

  if (profile.personality === 'premium') {
    const scarfColor = pickColor(['#c9a14e', '#a33a3a', '#2f5f88', '#4c7440', '#7a3b6a'])
    const scarf = new THREE.Group()
    scarf.add(finish([
      part(new THREE.TorusGeometry(.086, .036, 8, 18), scarfColor, { y: 1.40, z: .012, rx: Math.PI / 2 + .10 }),
      part(new THREE.BoxGeometry(.075, .22, .03), scarfColor, { x: -.062, y: 1.285, z: .088, rz: .14, rx: -.10 }),
      part(new THREE.BoxGeometry(.075, .26, .03), scarfColor, { x: -.105, y: 1.27, z: .035, rz: .10 }),
    ]))
    root.add(scarf)
  }
  if (profile.personality === 'budget' || isElderly) {
    const bagColor = pickColor(['#8a6a4a', '#5d6e58', '#7a4a40', '#3f4f6a', '#716b5a'])
    const tote = new THREE.Group()
    tote.position.set(-.20, .74, .01)
    tote.add(finish([
      part(new THREE.BoxGeometry(.24, .28, .12), bagColor, { y: -.24 }),
      part(new THREE.BoxGeometry(.245, .035, .125), '#4d3a2a', { y: -.13 }),
      part(new THREE.TorusGeometry(.105, .013, 6, 14, Math.PI), '#4d3a2a', { y: -.06, rz: Math.PI }),
    ]))
    root.add(tote)
  }

  // Small handbag in the free hand for some shoppers.
  if (!isElderly && profile.personality !== 'budget' && !profile.hasChild && random() < .34) {
    const bagColor = pickColor(['#7a3b3a', '#2f4f6a', '#c9a14e', '#4c7440', '#33383a', '#b06a2c', '#8a5a6a', '#d7d2c4'])
    const bag = new THREE.Group()
    bag.add(finish([
      part(new THREE.BoxGeometry(.19, .20, .085), bagColor, { y: -.305 }),
      part(new THREE.BoxGeometry(.195, .035, .09), shadeHex(bagColor, .74), { y: -.212 }),
      part(new THREE.TorusGeometry(.075, .011, 6, 14, Math.PI), shadeHex(bagColor, .82), { y: -.205 }),
      part(new THREE.BoxGeometry(.034, .024, .012), '#d9b25a', { y: -.300, z: .048 }),
    ]))
    bag.position.set(-.245, .90, .03)
    root.add(bag)
  }

  // Woven shopping basket with a raised handle.
  const wicker = pickColor(['#c56d37', '#a95b31', '#b9773f'])
  const wickerDark = '#8f4a26'
  const basketParts: THREE.BufferGeometry[] = []
  basketParts.push(part(new THREE.BoxGeometry(.43, .05, .34), wickerDark, { y: .075 }))
  for (const z of [-.155, .155]) basketParts.push(part(new THREE.BoxGeometry(.43, .07, .032), wicker, { y: .29, z }))
  for (const x of [-.2, .2]) basketParts.push(part(new THREE.BoxGeometry(.032, .28, .34), wicker, { x, y: .17 }))
  for (let i = 0; i < 5; i += 1) for (const z of [-.155, .155]) basketParts.push(part(new THREE.BoxGeometry(.026, .26, .014), wickerDark, { x: -.17 + i * .085, y: .17, z: z > 0 ? .168 : -.168 }))
  for (const x of [-.11, 0, .11]) basketParts.push(part(new THREE.TorusGeometry(.105, .014, 6, 12, Math.PI), wickerDark, { x, y: .33, ry: Math.PI / 2 }))
  const basket = new THREE.Group()
  basket.name = 'basket'
  basket.position.set(.235, .53, .16)
  basket.add(finish(basketParts))
  root.add(basket)

  let child: THREE.Group | undefined
  if (profile.hasChild) {
    const kid = buildPerson(hashKey(key + '|child'), {
      age: 'child',
      woman: random() < .5,
      scale: .60 + random() * .04,
      static: true,
    })
    child = kid.root
    child.name = 'child'
    child.position.set(-.48, 0, -.10)
    child.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true }
    })
    root.add(child)
  }

  const head = root.getObjectByName('head') as THREE.Group
  const arms = [root.getObjectByName('arm-l') as THREE.Group, root.getObjectByName('arm-r') as THREE.Group]
  const legs = [root.getObjectByName('leg-l') as THREE.Group, root.getObjectByName('leg-r') as THREE.Group]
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
