import * as THREE from 'three'
import type { ShopperProfile } from './customer-ai'

export type ShopperModel = { root: THREE.Group; basket: THREE.Group; arms: THREE.Group[]; legs: THREE.Group[]; head: THREE.Group; child?: THREE.Group }

let randomSource: () => number = Math.random
const pick = <T,>(list: T[]): T => list[Math.min(list.length - 1, Math.floor(randomSource() * list.length))]
const surface = (color: string, roughness = .7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const part = new THREE.Mesh(geometry, material)
  part.position.set(x, y, z)
  part.castShadow = true
  part.receiveShadow = true
  return part
}
const SKIN_TONES = ['#6d422c', '#855437', '#9f6746', '#b37a55', '#c68f68', '#d5a37d', '#8a5a3e', '#5e3927']
const HAIR_TONES = ['#1b1715', '#2a201c', '#3d2a1f', '#573b28', '#6f4a2c', '#95806a', '#141317', '#48342a']
const SHIRT_TONES = ['#1f6a60', '#5c3372', '#c26a2a', '#2f4f80', '#98343f', '#4c7440', '#8b5d2c', '#2f7480', '#b04a22', '#57437a', '#3f6a57', '#9c6a4c', '#d7d2c4', '#e6b23c', '#31556b', '#7a3040']
const PANTS_TONES = ['#2c3747', '#3d3a30', '#25313a', '#544435', '#35364a', '#28322d', '#4a4f63', '#5b4636']

/** Builds a detailed low-poly shopper with believable proportions, clothing layers and faces. */
let lookSequence = 0
export function buildShopperModel(profile: ShopperProfile): ShopperModel {
  let seed = (lookSequence++ * 2654435761 + profile.personality.length * 40503 + profile.ageGroup.length * 97 + (profile.hasChild ? 7919 : 13)) >>> 0
  randomSource = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const root = new THREE.Group()
  const height = profile.ageGroup === 'elderly' ? .94 : profile.ageGroup === 'teen' ? .91 : profile.ageGroup === 'parent' ? .99 : 1 + randomSource() * .07
  const skinColor = pick(SKIN_TONES)
  const hairColor = profile.ageGroup === 'elderly' ? pick(['#b9b5aa', '#d0ccc0', '#9d9a92']) : pick(HAIR_TONES)
  const shirtColor = pick(SHIRT_TONES)
  const pantsColor = pick(PANTS_TONES)
  const skin = surface(skinColor, .62)
  const skinShade = surface(new THREE.Color(skinColor).multiplyScalar(.82).getStyle(), .66)
  const shirt = surface(shirtColor, .82)
  const shirtDark = surface(new THREE.Color(shirtColor).multiplyScalar(.72).getStyle(), .86)
  const pants = surface(pantsColor, .88)
  const hair = surface(hairColor, .78)
  const eyeWhite = surface('#f6f3ea', .35)
  const iris = surface(pick(['#3a2416', '#2f4b63', '#3f5b3a', '#1f1c1b']), .3)
  const pupil = surface('#101010', .25)
  const lip = surface(pick(['#8c4a44', '#a25c54', '#7b3d3c']), .58)
  const shoe = surface(pick(['#2a2420', '#332b25', '#1f2329', '#40342b']), .62)
  const sole = surface('#d9d4c7', .8)

  // Torso with shoulders, collar and buttons.
  const torso = mesh(new THREE.CapsuleGeometry(.245, .40, 6, 14), shirt, 0, 1.03 * height, 0)
  torso.scale.set(1, height, .78)
  root.add(torso)
  const shoulders = mesh(new THREE.SphereGeometry(.265, 16, 10), shirt, 0, 1.24 * height, 0)
  shoulders.scale.set(1.05, .45, .78)
  root.add(shoulders)
  const placket = mesh(new THREE.BoxGeometry(.035, .36, .02), shirtDark, 0, 1.06 * height, .196)
  placket.scale.z = .9
  root.add(placket)
  for (const y of [1.18, 1.08, .98]) root.add(mesh(new THREE.SphereGeometry(.017, 8, 6), shirtDark, 0, y * height, .207))
  const collar = mesh(new THREE.TorusGeometry(.105, .028, 6, 14, Math.PI * 1.25), shirtDark, 0, 1.33 * height, .015)
  collar.rotation.x = Math.PI / 2 + .28
  collar.rotation.z = Math.PI * .875
  root.add(collar)
  const belt = mesh(new THREE.CylinderGeometry(.238, .238, .055, 16), surface('#2e231b', .55), 0, .82 * height, 0)
  belt.scale.z = .78
  root.add(belt)
  root.add(mesh(new THREE.BoxGeometry(.06, .045, .02), surface('#d4b25a', .32, .65), 0, .82 * height, .19))
  const hips = mesh(new THREE.SphereGeometry(.24, 14, 10), pants, 0, .78 * height, 0)
  hips.scale.set(1.02, .62, .8)
  root.add(hips)

  // Neck and head with ears, nose, mouth and expressive eyes.
  root.add(mesh(new THREE.CylinderGeometry(.075, .09, .13, 12), skin, 0, 1.36 * height, 0))
  const head = new THREE.Group()
  head.position.y = 1.44 * height
  head.rotation.x = .02
  const face = mesh(new THREE.SphereGeometry(.222, 20, 16), skin, 0, .12, 0)
  face.scale.set(.94, 1.06, .96)
  head.add(face)
  const jaw = mesh(new THREE.SphereGeometry(.16, 14, 10), skin, 0, .02, .03)
  jaw.scale.set(1.02, .8, .92)
  head.add(jaw)
  for (const side of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(.042, 8, 8), skinShade, side * .213, .115, -.01)
    ear.scale.set(.55, 1, .8)
    head.add(ear)
  }
  head.add(mesh(new THREE.SphereGeometry(.032, 8, 8), skinShade, 0, .095, .222))
  const noseBridge = mesh(new THREE.CapsuleGeometry(.018, .045, 3, 6), skin, 0, .125, .213)
  head.add(noseBridge)
  const mouth = mesh(new THREE.BoxGeometry(.082, .018, .02), lip, 0, .032, .203)
  mouth.rotation.x = .08
  head.add(mouth)
  for (const side of [-1, 1]) {
    const white = mesh(new THREE.SphereGeometry(.046, 10, 8), eyeWhite, side * .082, .145, .182)
    white.scale.set(1, .82, .55)
    head.add(white)
    head.add(mesh(new THREE.SphereGeometry(.024, 8, 8), iris, side * .082, .145, .204))
    head.add(mesh(new THREE.SphereGeometry(.011, 6, 6), pupil, side * .082, .145, .222))
    const brow = mesh(new THREE.BoxGeometry(.076, .014, .02), hair, side * .082, .203, .195)
    brow.rotation.z = side * -.12
    head.add(brow)
  }
  // Hair styles: short, bun, long, wavy and cap.
  const style = profile.ageGroup === 'elderly' ? pick([0, 0, 1, 2]) : pick([0, 1, 2, 2, 3, 3, 4])
  const cap = mesh(new THREE.SphereGeometry(.232, 18, 12), hair, 0, .195, -.012)
  cap.scale.set(.97, .62, 1)
  head.add(cap)
  const fringe = mesh(new THREE.BoxGeometry(.30, .075, .05), hair, 0, .235, .178)
  fringe.rotation.x = -.28
  head.add(fringe)
  if (style === 1) {
    head.add(mesh(new THREE.SphereGeometry(.095, 12, 10), hair, 0, .34, -.12))
    for (const side of [-1, 1]) head.add(mesh(new THREE.BoxGeometry(.035, .16, .08), hair, side * .21, .15, -.03))
  } else if (style === 2) {
    const backHair = mesh(new THREE.CapsuleGeometry(.16, .32, 4, 12), hair, 0, -.03, -.14)
    backHair.scale.set(1.03, 1, .55)
    head.add(backHair)
    for (const side of [-1, 1]) {
      const lock = mesh(new THREE.CapsuleGeometry(.05, .28, 4, 8), hair, side * .2, -.03, .02)
      head.add(lock)
    }
  } else if (style === 3) {
    for (let i = 0; i < 5; i++) {
      const curl = mesh(new THREE.SphereGeometry(.075, 10, 8), hair, (i - 2) * .085, .27 + (i % 2) * .035, -.03 - (i % 2) * .05)
      head.add(curl)
    }
    for (const side of [-1, 1]) head.add(mesh(new THREE.SphereGeometry(.075, 10, 8), hair, side * .18, .19, -.1))
  } else if (style === 4) {
    const beanie = mesh(new THREE.CylinderGeometry(.225, .238, .16, 18), surface(pick(['#b3402f', '#2e5b7a', '#3a6e4a', '#d1a13a']), .9), 0, .29, -.005)
    head.add(beanie)
    const cuff = mesh(new THREE.TorusGeometry(.228, .032, 6, 20), surface('#efe7d6', .9), 0, .225, -.005)
    cuff.rotation.x = Math.PI / 2
    head.add(cuff)
  }
  if (profile.ageGroup === 'elderly') {
    const frame = surface('#33383a', .4, .5)
    for (const side of [-1, 1]) {
      const rim = mesh(new THREE.TorusGeometry(.058, .008, 5, 14), frame, side * .082, .145, .212)
      head.add(rim)
    }
    head.add(mesh(new THREE.BoxGeometry(.06, .01, .012), frame, 0, .145, .215))
  } else if (profile.personality === 'regular' && randomSource() < .35) {
    const beard = mesh(new THREE.SphereGeometry(.105, 12, 8), hair, 0, .005, .12)
    beard.scale.set(1.15, .62, .72)
    head.add(beard)
  }
  root.add(head)

  // Arms: sleeve, forearm and hand on a shoulder pivot so walking swings them naturally.
  const arms: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const arm = new THREE.Group()
    arm.position.set(side * .305, 1.21 * height, 0)
    arm.add(mesh(new THREE.SphereGeometry(.095, 10, 8), shirt, 0, 0, 0))
    const sleeve = mesh(new THREE.CapsuleGeometry(.07, .22, 4, 9), shirt, side * .015, -.16, 0)
    sleeve.rotation.z = side * .06
    arm.add(sleeve)
    arm.add(mesh(new THREE.CapsuleGeometry(.058, .19, 4, 8), skin, 0, -.41, .015))
    const hand = mesh(new THREE.SphereGeometry(.07, 10, 8), skin, 0, -.55, .03)
    hand.scale.set(.9, 1.1, .82)
    arm.add(hand)
    arm.add(mesh(new THREE.SphereGeometry(.03, 6, 6), skin, side * -.045, -.5, .065))
    root.add(arm)
    arms.push(arm)
  }

  // Legs with layered trousers, ankle and detailed shoes.
  const legs: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const leg = new THREE.Group()
    leg.position.set(side * .135, .86 * height, 0)
    leg.add(mesh(new THREE.CapsuleGeometry(.105, .26, 4, 10), pants, 0, -.18, 0))
    leg.add(mesh(new THREE.CapsuleGeometry(.088, .28, 4, 9), pants, 0, -.5, 0))
    leg.add(mesh(new THREE.CylinderGeometry(.07, .07, .05, 10), surface(shirtColor, .85), 0, -.72, 0))
    leg.add(mesh(new THREE.BoxGeometry(.15, .085, .26), shoe, 0, -.8, .055))
    leg.add(mesh(new THREE.BoxGeometry(.158, .028, .275), sole, 0, -.852, .055))
    root.add(leg)
    legs.push(leg)
  }

  if (profile.personality === 'premium') {
    const scarf = mesh(new THREE.TorusGeometry(.185, .04, 7, 16), surface(pick(['#c9a14e', '#a33a3a', '#2f5f88']), .8), 0, 1.31 * height, .01)
    scarf.rotation.x = Math.PI / 2
    root.add(scarf)
  }
  if (profile.personality === 'budget' || profile.personality === 'elderly') {
    const tote = new THREE.Group()
    tote.position.set(-.34, .86, -.02)
    const bag = mesh(new THREE.BoxGeometry(.26, .3, .13), surface(pick(['#8a6a4a', '#5d6e58', '#7a4a40']), .92), 0, -.12, 0)
    tote.add(bag)
    const strap = mesh(new THREE.TorusGeometry(.11, .015, 5, 12, Math.PI), surface('#4d3a2a', .8), 0, .04, 0)
    strap.rotation.z = Math.PI
    tote.add(strap)
    root.add(tote)
  }

  // Shopping basket with a woven look and a raised handle.
  const basket = new THREE.Group()
  basket.position.set(.42, .56, .15)
  const wicker = surface(pick(['#c56d37', '#a95b31', '#b9773f']), .86)
  const wickerDark = surface('#8f4a26', .9)
  const base = mesh(new THREE.BoxGeometry(.43, .05, .34), wickerDark, 0, .075, 0)
  basket.add(base)
  for (const z of [-.155, .155]) basket.add(mesh(new THREE.BoxGeometry(.43, .07, .032), wicker, 0, .29, z))
  for (const x of [-.2, .2]) basket.add(mesh(new THREE.BoxGeometry(.032, .28, .34), wicker, x, .17, 0))
  for (let i = 0; i < 5; i++) {
    for (const z of [-.155, .155]) basket.add(mesh(new THREE.BoxGeometry(.026, .26, .014), wickerDark, -.17 + i * .085, .17, z > 0 ? .168 : -.168))
  }
  for (const x of [-.11, 0, .11]) {
    const handle = mesh(new THREE.TorusGeometry(.105, .014, 6, 12, Math.PI), wickerDark, x, .33, 0)
    handle.rotation.y = Math.PI / 2
    basket.add(handle)
  }
  root.add(basket)

  let child: THREE.Group | undefined
  if (profile.hasChild) {
    child = new THREE.Group()
    child.position.set(-.48, 0, -.18)
    const kidSkin = surface(pick(SKIN_TONES), .62)
    const kidShirt = surface(pick(['#e9a54b', '#6aa8cc', '#d76b75', '#87a858', '#f0d06a']), .82)
    const kidPants = surface(pick(PANTS_TONES), .88)
    const kidBody = mesh(new THREE.CapsuleGeometry(.135, .22, 4, 10), kidShirt, 0, .5, 0)
    kidBody.scale.z = .8
    child.add(kidBody)
    child.add(mesh(new THREE.CylinderGeometry(.045, .05, .07, 8), kidSkin, 0, .68, 0))
    const kidHead = new THREE.Group()
    kidHead.position.y = .72
    const kidFace = mesh(new THREE.SphereGeometry(.14, 14, 12), kidSkin, 0, .08, 0)
    kidHead.add(kidFace)
    for (const side of [-1, 1]) {
      kidHead.add(mesh(new THREE.SphereGeometry(.022, 6, 6), eyeWhite, side * .05, .095, .118))
      kidHead.add(mesh(new THREE.SphereGeometry(.012, 6, 6), pupil, side * .05, .095, .133))
    }
    const kidHair = mesh(new THREE.SphereGeometry(.145, 12, 9), surface(pick(HAIR_TONES), .8), 0, .165, -.012)
    kidHair.scale.set(1, .66, 1)
    kidHead.add(kidHair)
    child.add(kidHead)
    for (const side of [-1, 1]) {
      const kidArm = mesh(new THREE.CapsuleGeometry(.04, .18, 3, 6), kidShirt, side * .165, .49, 0)
      kidArm.rotation.z = side * .16
      child.add(kidArm)
      const kidLeg = mesh(new THREE.CapsuleGeometry(.055, .22, 3, 7), kidPants, side * .075, .17, 0)
      child.add(kidLeg)
      child.add(mesh(new THREE.BoxGeometry(.09, .055, .16), shoe, side * .075, .03, .03))
    }
    root.add(child)
  }

  return { root, basket, arms, legs, head, child }
}
