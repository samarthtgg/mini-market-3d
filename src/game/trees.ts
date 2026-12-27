import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Procedural tree kit for the market, the parking lot and the city streets.
 * Every tree grows from its own seed: a curved, tapering trunk with roots and branches,
 * and an irregular crown built from displaced leaf clusters. Bark and foliage use small
 * clean procedural DataTextures (no downloads, no DOM), and all trees share two materials,
 * so the static-scene bake merges them into just a couple of draw calls.
 */

type Rng = () => number

function makeRng(seed: number): Rng {
  let a = (seed >>> 0) || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 982451653)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  n = (n ^ (n >>> 16)) >>> 0
  return n / 4294967296
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed)
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

function makeDataTexture(width: number, height: number, shade: (x: number, y: number) => [number, number, number], srgb: boolean, repeatX: number, repeatY: number): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const [r, g, b] = shade(x, y)
    const i = (y * width + x) * 4
    data[i] = clamp(Math.round(r), 0, 255)
    data[i + 1] = clamp(Math.round(g), 0, 255)
    data[i + 2] = clamp(Math.round(b), 0, 255)
    data[i + 3] = 255
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace
  texture.repeat.set(repeatX, repeatY)
  texture.needsUpdate = true
  return texture
}

type TreeMaterials = { bark: THREE.MeshStandardMaterial; leaf: THREE.MeshStandardMaterial }
let cachedMaterials: TreeMaterials | undefined

function treeMaterials(): TreeMaterials {
  if (cachedMaterials) return cachedMaterials
  const barkShade = (x: number, y: number): [number, number, number] => {
    const u = x / 128, v = y / 256
    // Vertical ridges with fine cracks and a few mossy grey patches.
    const ridge = valueNoise(u * 16, v * 2.4, 11)
    const crack = valueNoise(u * 38, v * 7, 23)
    const knot = valueNoise(u * 5 + 3, v * 4 + 7, 31)
    let light = 0.34 + ridge * 0.46 + crack * 0.2
    if (knot > 0.64) light -= (knot - 0.64) * 1.3
    const moss = clamp((valueNoise(u * 6 + 9, v * 5 + 2, 41) - 0.6) * 2.4, 0, 1) * 0.35
    const r = 44 + light * 128 + moss * 26
    const g = 31 + light * 106 + moss * 46
    const b = 21 + light * 78 + moss * 18
    return [r, g, b]
  }
  const barkMap = makeDataTexture(128, 256, barkShade, true, 2, 2)
  const barkBump = makeDataTexture(128, 256, (x, y) => {
    const [r, g, b] = barkShade(x, y)
    const v = (r + g + b) / 3
    return [v, v, v]
  }, false, 2, 2)

  const leafShade = (x: number, y: number): [number, number, number] => {
    const u = x / 256, v = y / 256
    // Layered leaf clusters: broad clumps, mid leaves and fine sunlit speckles.
    const clump = valueNoise(u * 8, v * 8, 51)
    const leaf = valueNoise(u * 24 + clump * 3, v * 24, 67)
    const speck = valueNoise(u * 68, v * 68, 79)
    const gap = clamp((0.34 - clump) * 3.4, 0, 1)
    const light = clamp(clump * 0.42 + leaf * 0.4 + speck * 0.25 - gap * 0.4, 0, 1)
    const dark: [number, number, number] = [16, 38, 18]
    const mid: [number, number, number] = [52, 102, 38]
    const sun: [number, number, number] = [128, 160, 60]
    const hi: [number, number, number] = [186, 200, 104]
    let r: number, g: number, b: number
    if (light < 0.5) {
      const t = light / 0.5
      r = dark[0] + (mid[0] - dark[0]) * t
      g = dark[1] + (mid[1] - dark[1]) * t
      b = dark[2] + (mid[2] - dark[2]) * t
    } else if (light < 0.82) {
      const t = (light - 0.5) / 0.32
      r = mid[0] + (sun[0] - mid[0]) * t
      g = mid[1] + (sun[1] - mid[1]) * t
      b = mid[2] + (sun[2] - mid[2]) * t
    } else {
      const t = (light - 0.82) / 0.18
      r = sun[0] + (hi[0] - sun[0]) * t
      g = sun[1] + (hi[1] - sun[1]) * t
      b = sun[2] + (hi[2] - sun[2]) * t
    }
    return [r, g, b]
  }
  const leafMap = makeDataTexture(256, 256, leafShade, true, 2, 2)
  const leafBump = makeDataTexture(256, 256, (x, y) => {
    const [r, g, b] = leafShade(x, y)
    const v = clamp((r * 0.4 + g * 0.45 + b * 0.15) * 0.82, 0, 255)
    return [v, v, v]
  }, false, 2, 2)

  cachedMaterials = {
    bark: new THREE.MeshStandardMaterial({ map: barkMap, bumpMap: barkBump, bumpScale: 0.055, roughness: 0.93, metalness: 0, vertexColors: true }),
    leaf: new THREE.MeshStandardMaterial({ map: leafMap, bumpMap: leafBump, bumpScale: 0.04, roughness: 0.84, metalness: 0, vertexColors: true }),
  }
  return cachedMaterials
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

const UP = new THREE.Vector3(0, 1, 0)

function limb(from: THREE.Vector3, to: THREE.Vector3, radiusBase: number, radiusTip: number, color: THREE.Color, segments = 7): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(to, from)
  const length = Math.max(0.02, dir.length())
  const geo = new THREE.CylinderGeometry(radiusTip, radiusBase, length, segments, 1, false)
  geo.translate(0, length / 2, 0)
  const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize())
  geo.applyQuaternion(quaternion)
  geo.translate(from.x, from.y, from.z)
  return tinted(geo, color)
}

function leafBlob(radius: number, center: THREE.Vector3, phase: number, tint: THREE.Color): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const nx = x / radius, ny = y / radius, nz = z / radius
    const k = 1
      + 0.2 * Math.sin(nx * 4.3 + phase)
      + 0.16 * Math.sin(ny * 5.1 + phase * 1.7)
      + 0.14 * Math.sin(nz * 4.7 + phase * 0.6)
      + 0.1 * Math.sin((nx + ny + nz) * 6.4 + phase * 2.3)
    pos.setXYZ(i, x * k, y * k * 0.82, z * k)
  }
  geo.computeVertexNormals()
  const count = pos.count
  const data = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    const py = pos.getY(i), px = pos.getX(i)
    const up = clamp(py / (radius * 1.1), -1, 1) * 0.5 + 0.5
    const wobble = 0.045 * Math.sin(px * 3.4 + phase)
    const light = clamp(0.74 + up * 0.24 + wobble, 0.5, 1.12)
    data[i * 3] = clamp(light * tint.r, 0, 1.15)
    data[i * 3 + 1] = clamp(light * tint.g, 0, 1.15)
    data[i * 3 + 2] = clamp(light * tint.b, 0, 1.15)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(data, 3))
  geo.translate(center.x, center.y, center.z)
  return geo
}

type TreeShape = { trunkH: number; trunkR: number; crownR: number; branchLift: number; branchLen: number; branches: number; extras: number; topLift: number }
const SHAPES: TreeShape[] = [
  // Broad, rounded shade tree.
  { trunkH: 2.05, trunkR: 0.21, crownR: 1.75, branchLift: 0.75, branchLen: 0.95, branches: 5, extras: 3, topLift: 0.85 },
  // Tall, narrow tree.
  { trunkH: 2.6, trunkR: 0.17, crownR: 1.1, branchLift: 1.2, branchLen: 0.7, branches: 4, extras: 4, topLift: 1.35 },
  // Wide spreading umbrella crown.
  { trunkH: 1.8, trunkR: 0.25, crownR: 2.15, branchLift: 0.45, branchLen: 1.05, branches: 6, extras: 3, topLift: 0.72 },
  // Young slim tree.
  { trunkH: 1.4, trunkR: 0.13, crownR: 0.95, branchLift: 0.72, branchLen: 0.75, branches: 3, extras: 2, topLift: 0.7 },
]

/** Build one unique tree. `seed` changes trunk curve, branches, crown shape and leaf tint. */
export function buildTree(seed: number, options: { scale?: number } = {}): THREE.Group {
  const rng = makeRng(seed)
  const s = (options.scale ?? 1) * (0.92 + rng() * 0.16)
  const shapeIndex = Math.floor(rng() * SHAPES.length) % SHAPES.length
  const shape = SHAPES[shapeIndex]
  const styleName = ['round', 'tall', 'spreading', 'young'][shapeIndex]

  const bark = new THREE.Color().setRGB(0.86 + rng() * 0.12, 0.8 + rng() * 0.12, 0.7 + rng() * 0.12)
  const moss = new THREE.Color().setRGB(0.72 + rng() * 0.1, 0.82 + rng() * 0.1, 0.62 + rng() * 0.1)
  const leafTint = new THREE.Color().setRGB(0.86 + rng() * 0.24, 0.9 + rng() * 0.16, 0.72 + rng() * 0.26)

  const barkParts: THREE.BufferGeometry[] = []
  const leafParts: THREE.BufferGeometry[] = []

  // Trunk spine with a gentle lean and bend.
  const trunkH = shape.trunkH * s
  const leanX = (rng() - 0.5) * 0.5 * s
  const leanZ = (rng() - 0.5) * 0.5 * s
  const bendX = (rng() - 0.5) * 0.22 * s
  const bendZ = (rng() - 0.5) * 0.22 * s
  const spineAt = (t: number): THREE.Vector3 => new THREE.Vector3(
    leanX * t * t + bendX * Math.sin(t * Math.PI),
    trunkH * t,
    leanZ * t * t + bendZ * Math.sin(t * Math.PI * 1.3),
  )
  const steps = 4
  for (let i = 0; i < steps; i += 1) {
    const t0 = i / steps, t1 = (i + 1) / steps
    const r0 = shape.trunkR * s * (1 - t0 * 0.46)
    const r1 = shape.trunkR * s * (1 - t1 * 0.46)
    const c = bark.clone().lerp(moss, 0.55 * (1 - t1) + 0.1)
    barkParts.push(limb(spineAt(t0), spineAt(t1), r0, r1, c, 8))
  }
  // Root flare wedges.
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + rng() * 1.2
    const tip = new THREE.Vector3(Math.cos(angle) * 0.34 * s, -0.01, Math.sin(angle) * 0.34 * s)
    const base = new THREE.Vector3(Math.cos(angle) * 0.04 * s, 0.16 * s, Math.sin(angle) * 0.04 * s)
    barkParts.push(limb(base, tip, shape.trunkR * s * 0.46, shape.trunkR * s * 0.12, moss, 6))
  }

  const crownCenters: THREE.Vector3[] = []
  const topPoint = spineAt(1)
  // Branches reach out to the leafy clusters.
  for (let i = 0; i < shape.branches; i += 1) {
    const t = 0.5 + rng() * 0.42
    const start = spineAt(t)
    const azimuth = (i / shape.branches) * Math.PI * 2 + (rng() - 0.5) * 0.9
    const elevation = shapeIndex === 2
      ? 0.22 + rng() * 0.42
      : shapeIndex === 1
        ? 0.9 + rng() * 0.35
        : 0.55 + rng() * 0.4
    const dir = new THREE.Vector3(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation))
    const length = shape.crownR * s * (0.55 + rng() * 0.35) * shape.branchLen
    const end = start.clone().addScaledVector(dir, length)
    end.y += shape.branchLift * s * 0.35
    const middle = start.clone().lerp(end, 0.55)
    middle.y += length * 0.14
    const r0 = shape.trunkR * s * (0.5 - t * 0.18)
    const r1 = r0 * 0.6
    const r2 = r0 * 0.26
    barkParts.push(limb(start, middle, r0, r1, bark, 6))
    barkParts.push(limb(middle, end, r1, r2, bark, 5))
    crownCenters.push(new THREE.Vector3(end.x, end.y + 0.1 * s, end.z))
  }
  // Top clusters fill the crown above the trunk.
  for (let i = 0; i < shape.extras; i += 1) {
    const spread = shape.crownR * s * (shapeIndex === 1 ? 0.22 : 0.48)
    const center = new THREE.Vector3(
      topPoint.x + (rng() - 0.5) * spread * 1.6,
      topPoint.y + shape.topLift * s * (0.42 + (i / Math.max(1, shape.extras)) * 0.72) + rng() * 0.2 * s,
      topPoint.z + (rng() - 0.5) * spread * 1.6,
    )
    crownCenters.push(center)
  }
  // A small top branch under the highest cluster.
  const crownTop = crownCenters.reduce((best, p) => (p.y > best.y ? p : best), topPoint.clone())
  barkParts.push(limb(topPoint, crownTop, shape.trunkR * s * 0.42, shape.trunkR * s * 0.16, bark, 5))

  // Leafy blobs with noisy, irregular silhouettes.
  crownCenters.forEach((center, index) => {
    const isTop = index === crownCenters.length - 1
    const radius = shape.crownR * s * (shapeIndex === 1 ? 0.42 : 0.4) * (0.85 + rng() * 0.4) * (isTop ? 1.08 : 1)
    const dust = new THREE.Vector3((rng() - 0.5) * 0.16 * s, (rng() - 0.5) * 0.12 * s, (rng() - 0.5) * 0.16 * s)
    const blobTint = leafTint.clone().multiplyScalar(0.88 + rng() * 0.22)
    leafParts.push(leafBlob(radius, center.clone().add(dust), rng() * Math.PI * 2, blobTint))
  })

  const materials = treeMaterials()
  const tree = new THREE.Group()
  tree.name = `tree-${styleName}`
  const barkGeo = mergeGeometries(barkParts, false) ?? new THREE.BufferGeometry()
  const leafGeo = mergeGeometries(leafParts, false) ?? new THREE.BufferGeometry()
  for (const part of barkParts) part.dispose()
  for (const part of leafParts) part.dispose()
  const barkMesh = new THREE.Mesh(barkGeo, materials.bark)
  barkMesh.castShadow = true
  barkMesh.receiveShadow = true
  const leafMesh = new THREE.Mesh(leafGeo, materials.leaf)
  leafMesh.castShadow = true
  leafMesh.receiveShadow = true
  tree.add(barkMesh, leafMesh)
  const crownHeight = crownCenters.reduce((max, p) => Math.max(max, p.y), 0) + shape.crownR * s * 0.45
  tree.userData.tree = { seed, style: styleName, height: Number(crownHeight.toFixed(2)), leafTint: leafTint.getHexString() }
  return tree
}
