import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** One shared material for baked flat-coloured scenery: colour lives in the vertex data. */
export const bakedVertexMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: 0 })

const KEEP_ATTRIBUTES = ['position', 'normal', 'uv', 'color']

type Bucket = {
  material: THREE.Material
  plain: boolean
  geometries: THREE.BufferGeometry[]
  meshes: THREE.Mesh[]
  castShadow: boolean
  receiveShadow: boolean
}

/**
 * Merge the static meshes under `root` to cut draw calls.
 * With `plainStandard`, opaque untextured standard materials without emissive are baked into
 * one vertex-coloured mesh; everything else is merged per material. Meshes that are alone in
 * their bucket are left untouched, so named or animated objects keep working.
 */
export function bakeStaticGroup(root: THREE.Object3D, options: { skip?: (mesh: THREE.Mesh) => boolean; plainStandard?: boolean } = {}): number {
  root.updateMatrixWorld(true)
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const buckets = new Map<string, Bucket>()
  const sources: THREE.Mesh[] = []
  root.traverse(object => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh || Array.isArray(mesh.material) || !mesh.material) return
    if ((mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh) return
    if ((mesh as unknown as THREE.InstancedMesh).isInstancedMesh) return
    if ((mesh.material as THREE.ShaderMaterial).isShaderMaterial) return
    if (options.skip?.(mesh)) return
    sources.push(mesh)
  })
  for (const mesh of sources) {
    const material = mesh.material as THREE.MeshStandardMaterial
    if (!mesh.geometry.attributes.position) continue
    const attrs = KEEP_ATTRIBUTES.filter(name => mesh.geometry.attributes[name]).join(',')
    const indexed = mesh.geometry.index ? 'i' : 'n'
    const plain = !!options.plainStandard && !!material.isMeshStandardMaterial && !material.map && !material.transparent
      && !material.alphaMap && !material.vertexColors && material.emissive.getHex() === 0 && material.side === THREE.FrontSide && material.metalness <= .25
    const key = plain ? `plain|${attrs}|${indexed}` : `${material.uuid}|${attrs}|${indexed}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = { material: plain ? bakedVertexMaterial : material, plain, geometries: [], meshes: [], castShadow: false, receiveShadow: false }
      buckets.set(key, bucket)
    }
    const geometry = mesh.geometry.clone()
    for (const name of Object.keys(geometry.attributes)) if (!KEEP_ATTRIBUTES.includes(name)) geometry.deleteAttribute(name)
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld))
    if (plain) {
      const count = geometry.attributes.position.count
      const colors = new Float32Array(count * 3)
      const color = material.color ?? new THREE.Color('#ffffff')
      for (let i = 0; i < count; i += 1) { colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    }
    bucket.geometries.push(geometry)
    bucket.meshes.push(mesh)
    bucket.castShadow ||= mesh.castShadow
    bucket.receiveShadow ||= mesh.receiveShadow
  }
  let removed = 0
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) { bucket.geometries[0].dispose(); continue }
    const merged = mergeGeometries(bucket.geometries, false)
    for (const geometry of bucket.geometries) geometry.dispose()
    if (!merged) continue
    for (const mesh of bucket.meshes) mesh.parent?.remove(mesh)
    const baked = new THREE.Mesh(merged, bucket.material)
    baked.castShadow = bucket.castShadow
    baked.receiveShadow = bucket.receiveShadow
    root.add(baked)
    removed += bucket.meshes.length - 1
  }
  return removed
}
