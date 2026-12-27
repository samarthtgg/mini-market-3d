import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildCarMesh, spinCarWheels } from './ventures'

/**
 * Small city around the market: an extended main road with lane markings and a zebra crossing,
 * rows of procedurally built houses, city street lamps, traffic (cars, vans, buses) and
 * pedestrians walking on both pavements.
 *
 * Everything here is scenery. It uses merged / instanced geometry, one shared material per
 * kind and no extra lights or shadows so it stays cheap on low-end phones.
 */
export const CITY_ROAD = { halfLength: 88, minZ: 26.5, maxZ: 38.5 } as const
/** Far-pavement tree row leaves the gap at the player's house door. */
const HOUSE_TREE_GAP = 8.5

type VehicleKind = 'car' | 'van' | 'bus'
type Vehicle = { mesh: THREE.Object3D; x: number; z: number; dir: 1 | -1; speed: number; kind: VehicleKind }
type Pedestrian = {
  root: THREE.Group
  legL: THREE.Mesh
  legR: THREE.Mesh
  x: number
  z: number
  dir: 1 | -1
  speed: number
  phase: number
}
type Instance = { matrix: THREE.Matrix4; color?: THREE.Color }

const col = (hex: string): THREE.Color => new THREE.Color(hex)
const pick = <T,>(items: T[], random: () => number): T => items[Math.floor(random() * items.length) % items.length]

function makeRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function tinted(geo: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const count = geo.attributes.position.count
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    data[i * 3] = color.r
    data[i * 3 + 1] = color.g
    data[i * 3 + 2] = color.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(data, 3))
  return geo
}

function boxPart(w: number, h: number, d: number, color: THREE.Color, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d)
  if (rx) geo.rotateX(rx)
  if (ry) geo.rotateY(ry)
  if (rz) geo.rotateZ(rz)
  geo.translate(x, y, z)
  return tinted(geo, color)
}

function spherePart(radius: number, sx: number, sy: number, sz: number, color: THREE.Color, x: number, y: number, z: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 10, 8)
  geo.scale(sx, sy, sz)
  geo.translate(x, y, z)
  return tinted(geo, color)
}

function wheelPart(radius: number, width: number, x: number, y: number, z: number, tire: THREE.Color, rim: THREE.Color): THREE.BufferGeometry[] {
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 12)
  tireGeo.rotateX(Math.PI / 2)
  tireGeo.translate(x, y, z)
  const rimGeo = new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width * 1.06, 10)
  rimGeo.rotateX(Math.PI / 2)
  rimGeo.translate(x, y, z)
  return [tinted(tireGeo, tire), tinted(rimGeo, rim)]
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false)
  for (const part of parts) part.dispose()
  return merged ?? new THREE.BufferGeometry()
}

/** Build one vehicle body facing +x, with the road surface at y = 0. */
function vehicleGeometry(kind: VehicleKind, paint: THREE.Color): THREE.BufferGeometry {
  const dark = col('#1c2024')
  const glass = col('#253c49')
  const light = col('#fff2c2')
  const tail = col('#d93a30')
  const tire = col('#16191c')
  const rim = col('#aab2b6')
  const parts: THREE.BufferGeometry[] = []

  if (kind === 'bus') {
    parts.push(boxPart(8.8, 1.85, 2.5, paint, 0, 1.35, 0))
    parts.push(boxPart(8.44, 0.68, 2.54, glass, 0, 2.6, 0))
    parts.push(boxPart(8.84, 0.16, 2.5, paint, 0, 3.02, 0))
    parts.push(boxPart(0.08, 0.86, 2.12, glass, 4.42, 2.55, 0))
    parts.push(boxPart(0.1, 0.34, 1.3, dark, 4.46, 2.96, 0))
    parts.push(boxPart(0.16, 0.26, 2.36, dark, 4.38, 0.6, 0))
    parts.push(boxPart(0.16, 0.26, 2.36, dark, -4.38, 0.6, 0))
    for (const z of [-0.86, 0.86]) {
      parts.push(boxPart(0.08, 0.22, 0.4, light, 4.42, 0.92, z))
      parts.push(boxPart(0.08, 0.22, 0.4, tail, -4.42, 0.92, z))
    }
    for (const x of [-2.85, 2.85]) for (const z of [-1.12, 1.12]) parts.push(...wheelPart(0.48, 0.3, x, 0.48, z, tire, rim))
    return mergeParts(parts)
  }

  if (kind === 'van') {
    parts.push(boxPart(4.7, 1.5, 2.0, paint, 0, 1.05, 0))
    parts.push(boxPart(3.0, 0.46, 2.03, glass, -0.4, 1.42, 0))
    parts.push(boxPart(0.08, 0.56, 1.74, glass, 2.35, 1.32, 0))
    parts.push(boxPart(4.7, 0.16, 2.0, paint, 0, 1.88, 0))
    parts.push(boxPart(0.16, 0.24, 1.86, dark, 2.36, 0.5, 0))
    parts.push(boxPart(0.16, 0.24, 1.86, dark, -2.36, 0.5, 0))
    for (const z of [-0.66, 0.66]) {
      parts.push(boxPart(0.08, 0.2, 0.36, light, 2.36, 0.86, z))
      parts.push(boxPart(0.08, 0.2, 0.36, tail, -2.36, 0.86, z))
    }
    for (const x of [-1.5, 1.5]) for (const z of [-0.86, 0.86]) parts.push(...wheelPart(0.36, 0.26, x, 0.36, z, tire, rim))
    return mergeParts(parts)
  }

  parts.push(boxPart(4.1, 0.72, 1.8, paint, 0, 0.68, 0))
  parts.push(boxPart(2.05, 0.52, 1.64, glass, -0.12, 1.25, 0))
  parts.push(boxPart(1.45, 0.1, 1.52, paint, -0.12, 1.55, 0))
  parts.push(boxPart(0.18, 0.2, 1.72, dark, 2.0, 0.42, 0))
  parts.push(boxPart(0.18, 0.2, 1.72, dark, -2.0, 0.42, 0))
  for (const z of [-0.58, 0.58]) {
    parts.push(boxPart(0.08, 0.16, 0.32, light, 2.06, 0.76, z))
    parts.push(boxPart(0.08, 0.16, 0.32, tail, -2.06, 0.76, z))
  }
  for (const x of [-1.32, 1.32]) for (const z of [-0.84, 0.84]) parts.push(...wheelPart(0.33, 0.26, x, 0.33, z, tire, rim))
  return mergeParts(parts)
}

/** Build one person facing +x. Legs are separate so they can swing while walking. */
function personParts(random: () => number, woman: boolean): { body: THREE.BufferGeometry; leg: THREE.BufferGeometry } {
  const skin = col(pick(['#c68a5f', '#a9714a', '#e0ac82', '#8a5a3b', '#d49a6a', '#b57a52'], random))
  const hair = col(pick(['#1e1a17', '#2a211c', '#3a2a1e', '#4b3524', '#15120f', '#5b4636'], random))
  const top = col(pick(['#d95f4a', '#3f7fbf', '#e6a23c', '#4f9a6a', '#8a5fb5', '#d96a8b', '#2f8a86', '#e0d6c2', '#c94f43', '#556b8a', '#e07b39', '#6d8f4a'], random))
  const bottom = col(pick(['#33465c', '#3b3f45', '#5a4a3e', '#2f4f4b', '#6b5b4a', '#4a3f5c', '#7a4a4a', '#4b5c6b'], random))
  const shoes = col(pick(['#2a2420', '#3a3230', '#1f1c1b', '#5a4436'], random))

  const parts: THREE.BufferGeometry[] = [
    boxPart(0.27, 0.62, 0.46, top, 0, 1.05, 0),
    boxPart(0.12, 0.1, 0.14, skin, 0, 1.42, 0),
    spherePart(0.15, 1, 1, 1, skin, 0, 1.58, 0),
  ]
  if (woman) {
    parts.push(boxPart(0.3, 0.5, 0.5, top, 0, 0.78, 0))
    parts.push(spherePart(0.16, 1, 0.82, 1.05, hair, 0, 1.64, 0))
    parts.push(boxPart(0.14, 0.42, 0.28, hair, -0.1, 1.4, 0))
  } else {
    parts.push(boxPart(0.26, 0.2, 0.44, bottom, 0, 0.77, 0))
    parts.push(spherePart(0.155, 1, 0.62, 1, hair, 0, 1.67, 0))
  }
  for (const side of [-1, 1]) {
    parts.push(boxPart(0.15, 0.36, 0.15, top, 0, 1.13, side * 0.31))
    parts.push(boxPart(0.11, 0.34, 0.11, skin, 0, 0.82, side * 0.32))
  }
  const leg = mergeParts([
    boxPart(0.17, 0.6, 0.19, bottom, 0, -0.3, 0),
    boxPart(0.29, 0.11, 0.21, shoes, 0.04, -0.6, 0),
  ])
  return { body: mergeParts(parts), leg }
}

const dummy = new THREE.Object3D()
let roofGeometry: THREE.BufferGeometry | undefined
function pyramidRoofGeometry(): THREE.BufferGeometry {
  if (!roofGeometry) {
    roofGeometry = new THREE.ConeGeometry(1, 1, 4)
    roofGeometry.rotateY(Math.PI / 4)
    roofGeometry.translate(0, 0.5, 0)
  }
  return roofGeometry
}

function addInstance(list: Instance[], x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, color?: THREE.Color): void {
  dummy.position.set(x, y, z)
  dummy.rotation.set(0, ry, 0)
  dummy.scale.set(sx, sy, sz)
  dummy.updateMatrix()
  list.push({ matrix: dummy.matrix.clone(), color })
}

function makeInstanced(geometry: THREE.BufferGeometry, material: THREE.Material, list: Instance[]): THREE.InstancedMesh | undefined {
  if (!list.length) return undefined
  const mesh = new THREE.InstancedMesh(geometry, material, list.length)
  list.forEach((item, index) => {
    mesh.setMatrixAt(index, item.matrix)
    if (item.color) mesh.setColorAt(index, item.color)
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.castShadow = false
  mesh.receiveShadow = false
  return mesh
}

function proceduralColorTexture(key: string, width: number, height: number, shade: (x: number, y: number) => [number, number, number], srgb: boolean): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const [r, g, b] = shade(x, y)
    const index = (y * width + x) * 4
    data[index] = r
    data[index + 1] = g
    data[index + 2] = b
    data[index + 3] = 255
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  texture.name = key
  return texture
}

export class CityLife {
  private readonly movers: Vehicle[] = []
  private readonly peds: Pedestrian[] = []
  private readonly litWindowMat: THREE.MeshStandardMaterial
  private lampPoolMat?: THREE.MeshBasicMaterial
  private readonly lampLights: THREE.PointLight[] = []
  private time = 0

  constructor(private readonly scene: THREE.Scene, private readonly lampGlass?: THREE.MeshStandardMaterial) {
    // Emissive window map: warm lit panes with dark frames. The map also tints the glass in daylight.
    const windowTex = proceduralColorTexture('window-lit', 32, 32, (x, y) => {
      const frame = x < 2 || y < 2 || x > 29 || y > 29 || Math.abs(x - 15.5) < 1.2 || Math.abs(y - 15.5) < 1.2
      if (frame) return [22, 30, 36]
      const warm = 176 + ((x * 7 + y * 5) % 44)
      return [255, Math.min(255, warm + 46), Math.max(0, warm - 42)]
    }, true)
    this.litWindowMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: windowTex, roughness: 0.3, metalness: 0.12, emissive: col('#ffcf7a'), emissiveMap: windowTex, emissiveIntensity: 0.12 })
    this.buildGround()
    this.buildRoad()
    this.buildHouses()
    this.buildLamps()
    this.buildTrees()
    this.buildTraffic()
    this.buildPedestrians()
  }

  /** Windows light up after dark; the lamps share the market's roadside glass material. */
  setNight(night: number): void {
    this.litWindowMat.emissiveIntensity = 0.12 + 1.9 * night
    if (this.lampPoolMat) this.lampPoolMat.opacity = 0.02 + 0.5 * night
    for (const light of this.lampLights) light.intensity = 26 * night
  }

  update(dt: number): void {
    this.time += dt
    for (const vehicle of this.movers) {
      vehicle.x += vehicle.dir * vehicle.speed * dt
      if (vehicle.dir > 0 && vehicle.x > CITY_ROAD.halfLength + 2) vehicle.x = -CITY_ROAD.halfLength - 6
      if (vehicle.dir < 0 && vehicle.x < -CITY_ROAD.halfLength - 2) vehicle.x = CITY_ROAD.halfLength + 6
      vehicle.mesh.position.x = vehicle.x
      if (vehicle.kind === 'car') spinCarWheels(vehicle.mesh, vehicle.dir * vehicle.speed * dt)
    }
    for (const ped of this.peds) {
      ped.x += ped.dir * ped.speed * dt
      if (ped.dir > 0 && ped.x > CITY_ROAD.halfLength - 4) ped.x = -CITY_ROAD.halfLength + 4
      if (ped.dir < 0 && ped.x < -CITY_ROAD.halfLength + 4) ped.x = CITY_ROAD.halfLength - 4
      const cycle = this.time * (3.4 + ped.speed * 2.2) + ped.phase
      const swing = Math.sin(cycle) * 0.5
      ped.root.position.set(ped.x, Math.abs(Math.sin(cycle)) * 0.035, ped.z)
      ped.root.rotation.set(0, ped.dir > 0 ? 0 : Math.PI, 0)
      ped.legL.rotation.z = swing
      ped.legR.rotation.z = -swing
    }
  }

  private buildGround(): void {
    const grass = proceduralColorTexture('city-grass', 128, 128, (x, y) => {
      const n1 = ((x * 31 + y * 17 + x * y * 7) % 23) / 23
      const n2 = ((x * 11 + y * 29) % 13) / 13
      const v = 112 + n1 * 26 + n2 * 14
      return [Math.round(v * 0.72), Math.round(v), Math.round(v * 0.62)]
    }, true)
    grass.repeat.set(24, 14)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 120),
      new THREE.MeshStandardMaterial({ map: grass, bumpMap: grass, bumpScale: 0.05, roughness: 1 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.set(0, -0.09, 46)
    this.scene.add(ground)
  }

  private buildRoad(): void {
    const asphalt = proceduralColorTexture('city-asphalt', 128, 128, (x, y) => {
      const grain = ((x * 37 + y * 53 + x * y * 11) % 29) / 29
      const speck = ((x * 13 + y * 7) % 11) / 11
      const v = 80 + grain * 18 + speck * 10
      return [Math.round(v), Math.round(v + 4), Math.round(v + 2)]
    }, true)
    asphalt.repeat.set(26, 2)
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(CITY_ROAD.halfLength * 2, CITY_ROAD.maxZ - CITY_ROAD.minZ),
      new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.88 }),
    )
    road.rotation.x = -Math.PI / 2
    road.position.set(0, -0.04, (CITY_ROAD.minZ + CITY_ROAD.maxZ) / 2)
    this.scene.add(road)

    const paver = proceduralColorTexture('city-paver', 64, 64, (x, y) => {
      const joint = x % 16 < 1 || y % 16 < 1
      const shade = 172 + ((x * 13 + y * 7) % 17)
      const v = joint ? shade - 34 : shade
      return [v, v - 2, v - 10]
    }, true)
    paver.repeat.set(8, 4)
    const sidewalkMat = new THREE.MeshStandardMaterial({ map: paver, bumpMap: paver, bumpScale: 0.025, roughness: 0.7 })
    const addPaving = (x: number, z: number, w: number, d: number): void => {
      const paving = new THREE.Mesh(new THREE.PlaneGeometry(w, d), sidewalkMat)
      paving.rotation.x = -Math.PI / 2
      paving.position.set(x, -0.012, z)
      this.scene.add(paving)
    }
    // Pavements run past the market row on both sides of the extended road.
    for (const x of [-53, 53]) {
      addPaving(x, 40.35, 74, 3.7)
      addPaving(x, 25.05, 74, 2.9)
    }
    const curbMat = new THREE.MeshStandardMaterial({ color: '#8b9189', roughness: 0.8 })
    for (const x of [-52, 52]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(76, 0.16, 0.32), curbMat)
      curb.position.set(x, 0.035, CITY_ROAD.minZ)
      this.scene.add(curb)
    }
    const farCurb = new THREE.Mesh(new THREE.BoxGeometry(CITY_ROAD.halfLength * 2, 0.16, 0.3), curbMat)
    farCurb.position.set(0, 0.035, CITY_ROAD.maxZ + 0.15)
    this.scene.add(farCurb)

    // Painted lines: double yellow centre, white edges and dashed lane dividers.
    const line = (z: number, color: string): void => {
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(CITY_ROAD.halfLength * 2 - 2, 0.13),
        new THREE.MeshStandardMaterial({ color, roughness: 0.72 }),
      )
      strip.rotation.x = -Math.PI / 2
      strip.position.set(0, -0.024, z)
      this.scene.add(strip)
    }
    line(32.34, '#e8c24b')
    line(32.66, '#e8c24b')
    line(27.0, '#e9e8df')
    line(38.0, '#e9e8df')

    const dashMat = new THREE.MeshStandardMaterial({ color: '#e9e8df', roughness: 0.72 })
    const dashes: Instance[] = []
    for (const z of [29.76, 35.24]) for (let x = -86; x <= 86; x += 5.2) addInstance(dashes, x, -0.02, z, 2.5, 0.016, 0.13)
    const dashMesh = makeInstanced(new THREE.BoxGeometry(1, 1, 1), dashMat, dashes)
    if (dashMesh) this.scene.add(dashMesh)

    // Zebra crossings on both sides of the market frontage.
    const zebra: Instance[] = []
    for (const x of [-20, 20]) for (let z = 27.35; z <= 37.7; z += 1.02) addInstance(zebra, x, -0.02, z, 3.2, 0.016, 0.55)
    const zebraMesh = makeInstanced(new THREE.BoxGeometry(1, 1, 1), dashMat, zebra)
    if (zebraMesh) this.scene.add(zebraMesh)
  }

  private buildHouses(): void {
    const random = makeRng(20261224)
    const wallColors = ['#f1dfc0', '#ecd0ad', '#e9d6b8', '#dfe6d2', '#cfe1e6', '#f3d3b8', '#e8c7b0', '#d8e0cc', '#f4e6c8', '#e5c9a8', '#dce3e8', '#e7d4ae'].map(col)
    const roofColors = ['#b25b3c', '#a8503a', '#9c4d33', '#8d4a35', '#6d5a52', '#5c6670', '#7b4a38'].map(col)
    const doorColors = ['#3c7a70', '#7b4c34', '#41586e', '#8a5a2f', '#5c3d2e', '#27605a'].map(col)
    const chimneyColor = col('#8a5a48')

    const bodies: Instance[] = []
    const roofs: Instance[] = []
    const slabs: Instance[] = []
    const doors: Instance[] = []
    const windowsDark: Instance[] = []
    const windowsLit: Instance[] = []
    const chimneys: Instance[] = []

    const rows: { frontZ: number; facing: 1 | -1; minAbsX: number; stepMin: number; stepMax: number; tallChance: number }[] = [
      { frontZ: 42.9, facing: -1, minAbsX: 18.2, stepMin: 6.4, stepMax: 7.9, tallChance: 0.18 },
      { frontZ: 53.6, facing: -1, minAbsX: 0, stepMin: 7.4, stepMax: 9.6, tallChance: 0.55 },
      { frontZ: 23.9, facing: 1, minAbsX: 18.2, stepMin: 6.4, stepMax: 7.9, tallChance: 0.18 },
    ]

    for (const row of rows) {
      let cursor = -82 + random() * 3
      while (cursor <= 80) {
        const w = 4.6 + random() * 1.8
        const d = 4.6 + random() * 1.1
        const cx = cursor + w / 2
        cursor += w + 0.7 + random() * 1.6
        if (Math.abs(cx) < row.minAbsX) continue
        // Keep the frontage clear for the customer parking lot and the loading dock.
        if (row.frontZ === 23.9) continue

        const tall = random() < row.tallChance
        const h = tall ? 5.0 + random() * 1.3 : 2.9 + random() * 1.1
        const flat = tall || random() < 0.22
        const roofH = flat ? 0.26 : 1.4 + random() * 0.9
        const cz = row.frontZ - row.facing * (d / 2)
        const wall = pick(wallColors, random)
        const roofColor = pick(roofColors, random)

        addInstance(bodies, cx, h / 2, cz, w, h, d, 0, wall)
        if (flat) {
          addInstance(slabs, cx, h + 0.12, cz, w + 0.24, 0.24, d + 0.24, 0, roofColor)
        } else {
          addInstance(roofs, cx, h, cz, (w / 2 + 0.38) / Math.SQRT1_2, roofH, (d / 2 + 0.38) / Math.SQRT1_2, 0, roofColor)
          if (random() < 0.45) addInstance(chimneys, cx + (random() - 0.5) * w * 0.5, h + roofH * 0.55, cz + (random() - 0.5) * d * 0.3, 0.42, 1.25, 0.42, 0, chimneyColor)
        }

        const face = row.frontZ + row.facing * 0.04
        const doorSide = random() < 0.5 ? -1 : 1
        addInstance(doors, cx + doorSide * w * 0.22, 1.03, face, 0.96, 2.05, 0.14, 0, pick(doorColors, random))
        const windowRows = tall ? [1.62, 4.02] : [1.62]
        for (const wy of windowRows) {
          const positions = wy > 3 ? [cx - w * 0.24, cx + w * 0.24] : [cx - doorSide * w * 0.24]
          for (const wx of positions) {
            const lit = random() < (row.tallChance > 0.3 ? 0.46 : 0.32)
            addInstance(lit ? windowsLit : windowsDark, wx, wy, face - row.facing * 0.01, 0.9, 1.05, 0.13)
          }
        }
      }
    }

    const unitBox = new THREE.BoxGeometry(1, 1, 1)
    const stucco = proceduralColorTexture('city-stucco', 64, 64, (x, y) => {
      const v = 222 + ((x * 17 + y * 11 + x * y) % 21)
      return [v, v - 2, v - 6]
    }, true)
    stucco.repeat.set(2, 2)
    const roofTile = proceduralColorTexture('city-roof-tile', 64, 64, (x, y) => {
      const ridge = y % 12 < 2 ? -34 : 0
      const overlap = (x + (Math.floor(y / 12) % 2) * 6) % 12 < 1 ? -18 : 0
      const v = 214 + ((x * 7 + y * 5) % 15) + ridge + overlap
      return [v, v - 2, v - 4]
    }, true)
    roofTile.repeat.set(4, 3)
    const wallMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: stucco, bumpMap: stucco, bumpScale: 0.03, roughness: 0.88 })
    const roofMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: roofTile, bumpMap: roofTile, bumpScale: 0.04, roughness: 0.82 })
    const doorMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 })
    const chimneyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })
    const darkWindowMat = new THREE.MeshStandardMaterial({ color: '#2b3a44', roughness: 0.22, metalness: 0.25 })
    const parts: (THREE.InstancedMesh | undefined)[] = [
      makeInstanced(unitBox, wallMat, bodies),
      makeInstanced(pyramidRoofGeometry(), roofMat, roofs),
      makeInstanced(unitBox, roofMat, slabs),
      makeInstanced(unitBox, doorMat, doors),
      makeInstanced(unitBox, darkWindowMat, windowsDark),
      makeInstanced(unitBox, this.litWindowMat, windowsLit),
      makeInstanced(unitBox, chimneyMat, chimneys),
    ]
    for (const part of parts) if (part) this.scene.add(part)
  }

  private buildLamps(): void {
    const postMat = new THREE.MeshStandardMaterial({ color: '#253a35', metalness: 0.7, roughness: 0.34 })
    const glassMat = this.lampGlass ?? new THREE.MeshStandardMaterial({ color: '#ffdc8a', emissive: col('#ffc45e'), emissiveIntensity: 1.2, roughness: 0.24 })
    if (!glassMat.emissiveMap) {
      glassMat.emissive = glassMat.emissive ?? col('#ffc45e')
      glassMat.emissiveMap = proceduralColorTexture('lamp-lens', 32, 32, (x, y) => {
        const frame = x < 2 || y < 2 || x > 29 || y > 29 || Math.abs(x - 15.5) < 1 || Math.abs(y - 15.5) < 1
        if (frame) return [18, 20, 22]
        const glow = 190 + ((x * 5 + y * 3) % 60)
        return [glow, Math.round(glow * 0.84), Math.round(glow * 0.5)]
      }, true)
    }
    const posts: Instance[] = []
    const arms: Instance[] = []
    const lanterns: Instance[] = []
    const caps: Instance[] = []
    for (const side of [-1, 1]) {
      for (const x of [22, 36, 50, 64, 78]) {
        for (const edge of [-1, 1]) {
          const postX = side * x
          const postZ = edge < 0 ? 25.95 : 39.05
          const armDir = edge < 0 ? 1 : -1
          addInstance(posts, postX, 1.8, postZ, 1, 1, 1)
          addInstance(arms, postX, 3.6, postZ + armDir * 0.42, 0.07, 0.07, 0.84)
          addInstance(lanterns, postX, 3.72, postZ + armDir * 0.78, 0.36, 0.44, 0.36)
          addInstance(caps, postX, 3.99, postZ + armDir * 0.78, 0.46, 0.08, 0.46)
        }
      }
    }
    const postGeo = new THREE.CylinderGeometry(0.055, 0.085, 3.6, 8)
    const parts: (THREE.InstancedMesh | undefined)[] = [
      makeInstanced(postGeo, postMat, posts),
      makeInstanced(unitBoxSafe(), postMat, arms),
      makeInstanced(unitBoxSafe(), glassMat, lanterns),
      makeInstanced(unitBoxSafe(), postMat, caps),
    ]
    for (const part of parts) if (part) this.scene.add(part)
    // Soft light pools on the pavement plus a few real point lights with inverse-square falloff.
    const poolTex = proceduralColorTexture('lamp-pool', 64, 64, (x, y) => {
      const d = Math.hypot(x - 31.5, y - 31.5) / 32
      const v = Math.max(0, 1 - d) ** 2 * 255
      return [v, Math.round(v * 0.8), Math.round(v * 0.46)]
    }, true)
    this.lampPoolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0.03, blending: THREE.AdditiveBlending, depthWrite: false, color: '#ffe0a0' })
    const pools: Instance[] = []
    for (const side of [-1, 1]) {
      for (const x of [22, 36, 50, 64]) {
        for (const edge of [-1, 1]) {
          const postZ = edge < 0 ? 25.95 : 39.05
          const poolMatrix = new THREE.Matrix4().compose(
            new THREE.Vector3(side * x, 0.03, postZ + (edge < 0 ? -0.9 : 0.9)),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
            new THREE.Vector3(9, 9, 1),
          )
          pools.push({ matrix: poolMatrix })
        }
      }
    }
    const poolMesh = makeInstanced(new THREE.PlaneGeometry(1, 1), this.lampPoolMat, pools)
    if (poolMesh) { poolMesh.renderOrder = 2; this.scene.add(poolMesh) }
    for (const x of [-50, -22, 22, 50]) {
      const light = new THREE.PointLight('#ffd28a', 0, 24, 2)
      light.position.set(x, 3.7, 26.4)
      this.scene.add(light)
      this.lampLights.push(light)
    }
  }

  /** Street trees line both pavements: instanced trunks and two-tone crowns, no extra draw calls per tree. */
  private buildTrees(): void {
    const random = makeRng(9001)
    const spots: [number, number][] = []
    for (const side of [-1, 1]) {
      for (let x = 26; x <= 82; x += 8) {
        if (side > 0 && x >= 16 && x <= 35) continue
        if (side < 0 && x >= 16 && x <= 52) continue
        spots.push([side * x, 25.55])
      }
      for (let x = 22; x <= 82; x += 8) {
        if (Math.abs(x + HOUSE_TREE_GAP) < 4.6) continue
        spots.push([-side * x, 41.15])
      }
    }
    const trunks: Instance[] = []
    const crowns: Instance[] = []
    const leafColors = ['#3f8a4e', '#4f9c57', '#5bac5e', '#357a47', '#6ab45f'].map(col)
    for (const [x, z] of spots) {
      const scale = 0.86 + random() * 0.34
      const tilt = (random() - 0.5) * 0.12
      addInstance(trunks, x, 0.95 * scale, z, scale, scale, scale, 0, col('#7a5638'))
      const leaf = pick(leafColors, random)
      addInstance(crowns, x + tilt, 2.45 * scale, z, 1.15 * scale, 1.05 * scale, 1.15 * scale, random() * Math.PI, leaf)
      addInstance(crowns, x - tilt * 1.6 + 0.22, 2.05 * scale, z + 0.18, 0.84 * scale, 0.78 * scale, 0.84 * scale, random() * Math.PI, leaf)
      addInstance(crowns, x + tilt + 0.05, 3.05 * scale, z - 0.1, 0.76 * scale, 0.72 * scale, 0.76 * scale, random() * Math.PI, leafColors[(leafColors.indexOf(leaf) + 1) % leafColors.length])
    }
    const trunkMesh = makeInstanced(new THREE.CylinderGeometry(0.12, 0.2, 1.9, 7), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94 }), trunks)
    const crownMesh = makeInstanced(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), crowns)
    if (trunkMesh) { trunkMesh.castShadow = false; trunkMesh.receiveShadow = true; this.scene.add(trunkMesh) }
    if (crownMesh) { crownMesh.castShadow = false; crownMesh.receiveShadow = true; this.scene.add(crownMesh) }
    // Small tree pits in the paving around each trunk.
    const pits: Instance[] = []
    for (const [x, z] of spots) addInstance(pits, x, 0.005, z, 1.5, 0.012, 1.3, 0, col('#6f5b44'))
    const pitMesh = makeInstanced(unitBoxSafe(), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), pits)
    if (pitMesh) this.scene.add(pitMesh)
  }

  private buildTraffic(): void {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.28 })
    const carPaint = ['#c94f43', '#2f6fb5', '#e6b84d', '#3f8f5c', '#e8e3da', '#5b3f8c', '#d97b32', '#2a3036', '#1f8a86', '#a3242b']
    const busPaint = ['#c8622f', '#2e8a7a', '#d8a53c'].map(col)
    const lanes: { z: number; dir: 1 | -1; speed: number; kinds: VehicleKind[] }[] = [
      { z: 28.35, dir: 1, speed: 6.4, kinds: ['car', 'bus', 'car'] },
      { z: 31.05, dir: 1, speed: 8.2, kinds: ['car', 'car', 'van', 'car'] },
      { z: 33.95, dir: -1, speed: 8.0, kinds: ['car', 'van', 'car', 'car'] },
      { z: 36.65, dir: -1, speed: 6.6, kinds: ['bus', 'car', 'car'] },
    ]
    const span = CITY_ROAD.halfLength * 2 - 8
    const random = makeRng(77)
    for (const lane of lanes) {
      lane.kinds.forEach((kind, index) => {
        const x = -CITY_ROAD.halfLength + 4 + ((index + 0.35 + random() * 0.3) / lane.kinds.length) * span
        let mesh: THREE.Object3D
        if (kind === 'car') {
          // Realistic clearcoat cars for road traffic; the body faces +z so turn it along the lane.
          const car = buildCarMesh(pick(carPaint, random))
          car.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = false } })
          car.position.set(x, 0, lane.z)
          car.rotation.y = lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2
          mesh = car
        } else {
          const paint = pick(busPaint, random)
          const part = new THREE.Mesh(vehicleGeometry(kind, paint), material)
          part.userData.dynamic = true
          part.castShadow = false
          part.receiveShadow = false
          part.position.set(x, 0, lane.z)
          part.rotation.y = lane.dir > 0 ? 0 : Math.PI
          mesh = part
        }
        this.scene.add(mesh)
        this.movers.push({ mesh, x, z: lane.z, dir: lane.dir, speed: lane.speed, kind })
      })
    }
  }

  private buildPedestrians(): void {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })
    const random = makeRng(4242)
    const lanes = [40.2, 40.65, 24.95, 25.25]
    const count = 16
    for (let i = 0; i < count; i += 1) {
      const woman = i % 2 === 1
      const { body, leg } = personParts(random, woman)
      const root = new THREE.Group()
      const bodyMesh = new THREE.Mesh(body, material)
      bodyMesh.castShadow = false
      const legGeo = leg
      const legL = new THREE.Mesh(legGeo, material)
      const legR = new THREE.Mesh(legGeo, material)
      legL.position.set(0, 0.68, -0.13)
      legR.position.set(0, 0.68, 0.13)
      legL.castShadow = false
      legR.castShadow = false
      root.add(bodyMesh, legL, legR)
      const scale = 0.92 + random() * 0.14
      root.scale.setScalar(scale)
      const z = lanes[i % lanes.length]
      const x = -CITY_ROAD.halfLength + 6 + ((i + random() * 0.6) / count) * (CITY_ROAD.halfLength * 2 - 12)
      const dir: 1 | -1 = random() < 0.5 ? 1 : -1
      root.position.set(x, 0, z)
      this.scene.add(root)
      this.peds.push({ root, legL, legR, x, z, dir, speed: 0.85 + random() * 0.6, phase: random() * Math.PI * 2 })
    }
  }
}

let cachedUnitBox: THREE.BoxGeometry | undefined
function unitBoxSafe(): THREE.BoxGeometry {
  cachedUnitBox ??= new THREE.BoxGeometry(1, 1, 1)
  return cachedUnitBox
}
