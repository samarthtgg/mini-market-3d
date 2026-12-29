import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js'
import type { Quality } from './save'

type Preset = {
  pixelRatio: number; shadows: boolean; shadowMap: number; shadowFilter: THREE.ShadowMapType
  bloom: boolean; ssao: boolean; antialias: boolean; anisotropy: number; bloomStrength: number; bloomRadius: number; bloomThreshold: number
  envIntensity: number; exposure: number
  grading: boolean; saturation: number; contrast: number; temperature: number; vignette: number
}
// Shadows: high uses soft-filtered shadows. Low and medium use the cheaper single-pixel filter
// (three evaluates one shadow sample instead of a blur tap for every lit pixel). VSM is never used:
// it blurs the shadow map and costs much more on phones and laptops.
// Every tier keeps antialiasing. Battery saver draws one pixel per screen pixel so phones stay
// smooth, and also swaps the heavy PBR materials for cheap lit ones (see `cheapMaterial`).
// Lower tiers save cost with fewer shadows and no post-processing, not with blur.
// Post-processing (bloom, colour grading) runs only on high, so medium renders the scene directly.
export const QUALITY_PRESETS: Record<Quality, Preset> = {
  low: { pixelRatio: 1, shadows: false, shadowMap: 512, shadowFilter: THREE.PCFShadowMap, bloom: false, ssao: false, antialias: true, anisotropy: 1, bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1, envIntensity: 0.45, exposure: 1.0, grading: false, saturation: 1.04, contrast: 1.02, temperature: 0.01, vignette: 0 },
  medium: { pixelRatio: 2, shadows: true, shadowMap: 1024, shadowFilter: THREE.PCFShadowMap, bloom: false, ssao: false, antialias: true, anisotropy: 4, bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1, envIntensity: 0.65, exposure: 1.02, grading: false, saturation: 1.06, contrast: 1.04, temperature: 0.025, vignette: 0 },
  high: { pixelRatio: 2, shadows: true, shadowMap: 2048, shadowFilter: THREE.PCFSoftShadowMap, bloom: true, ssao: false, antialias: true, anisotropy: 4, bloomStrength: 0.5, bloomRadius: 0.5, bloomThreshold: 0.95, envIntensity: 0.85, exposure: 1.08, grading: true, saturation: 1.12, contrast: 1.08, temperature: 0.035, vignette: 0.22 },
}

/** Pick a starting quality from device hints; the player can override it in Settings. */
export function suggestQuality(): Quality {
  const coarse = matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency ?? 4
  if (coarse) {
    // Phones and tablets: always start at battery saver. It keeps the picture sharp (antialiasing on)
    // and cheap lit materials) but drops shadows and post-processing.
    // Players can raise it to Balanced or Ultra in Settings.
    return 'low'
  }
  if (cores >= 8) return 'high'
  if (cores >= 4) return 'medium'
  return 'low'
}

/** A procedural HDR-style image: gradient sky, bright sun, warm and cool bounce panels. Used as image-based lighting. */
function buildEnvironmentScene(): THREE.Scene {
  const scene = new THREE.Scene()
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir); float h = clamp(d.y, -1.0, 1.0);
          vec3 top = vec3(0.18, 0.42, 0.88); vec3 horizon = vec3(0.96, 0.9, 0.82); vec3 ground = vec3(0.24, 0.22, 0.18);
          vec3 col = d.y >= 0.0 ? mix(horizon, top, pow(h, 0.55)) : mix(horizon * 0.75, ground, pow(-h, 0.45));
          float s = max(dot(d, normalize(vec3(-0.42, 0.58, 0.7))), 0.0);
          col += vec3(1.0, 0.92, 0.74) * (pow(s, 1200.0) * 90.0 + pow(s, 32.0) * 2.2 + pow(s, 6.0) * 0.6);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  )
  scene.add(sky)
  const panel = (color: string, w: number, h: number, x: number, y: number, z: number, ry: number, rx = 0) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, 0); scene.add(mesh)
  }
  panel('#ffe6c0', 22, 9, 0, 5, -9, 0)                 // warm sunlit wall
  panel('#bfe2ff', 18, 10, 11, 7, 2, -Math.PI / 2)    // cool sky fill
  panel('#ffd3a0', 12, 6, -10, 3, 4, Math.PI / 2)     // warm bounce
  panel('#3f7a5e', 16, 6, 2, 2, 11, Math.PI)          // green foliage bounce
  panel('#dfeeff', 18, 18, 0, 14, 0, 0, Math.PI / 2)  // overhead soft skylight
  return scene
}

function createEnvironment(gl: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(gl)
  const scene = buildEnvironmentScene()
  const texture = pmrem.fromScene(scene, 0.035, 0.1, 120).texture
  scene.traverse(object => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.geometry.dispose()
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const material of materials) material.dispose()
  })
  pmrem.dispose()
  return texture
}

/** Display-space colour grading: warmth, contrast, saturation and a soft vignette. */
const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    saturation: { value: 1 },
    contrast: { value: 1 },
    temperature: { value: 0 },
    vignette: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float saturation; uniform float contrast; uniform float temperature; uniform float vignette; varying vec2 vUv;
    void main(){
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = src.rgb;
      c.r += temperature * 0.6; c.g += temperature * 0.08; c.b -= temperature * 0.6;
      c = (c - 0.5) * contrast + 0.5;
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(lum), c, saturation);
      vec2 p = vUv - 0.5;
      float vig = smoothstep(0.95, 0.28, length(p) * 1.15);
      c *= mix(1.0, vig, vignette);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), src.a);
    }`,
}

/**
 * Owns the WebGL renderer, the optional post-processing chain and resize handling.
 * Scenes call `render(scene, camera)`; they never touch the composer directly.
 * When frames get slow, the render resolution drops smoothly so play stays responsive.
 */
export class Renderer {
  readonly gl: THREE.WebGLRenderer
  private composer?: EffectComposer
  private bloom?: UnrealBloomPass
  private ssao?: SSAOPass
  private ssaoEnabled = true
  private preset: Preset
  private scene?: THREE.Scene
  private camera?: THREE.PerspectiveCamera
  private lastScene?: THREE.Scene
  private composerKey = ''
  private environment?: THREE.Texture
  private renderScale = 1
  private frameTime = 1 / 60
  private lastFrameAt = 0
  private slowFor = 0
  private fastFor = 0
  private bloomEnabled = true
  private readonly tunedScenes = new WeakMap<THREE.Scene, number>()
  private shadowFrame = 0
  private frameCap = 0
  private nextFrameAt = 0
  // Battery saver swaps MeshStandard/MeshPhysical materials for MeshLambert ones. That removes the
  // expensive per-pixel PBR and environment-light maths while keeping colour, textures and lights.
  private lite = false
  private liteTick = 0
  private readonly cheapByOriginal = new Map<THREE.Material, THREE.MeshLambertMaterial>()
  private liteScene?: THREE.Scene
  private static readonly MIN_SCALE = 0.7

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality) {
    this.preset = QUALITY_PRESETS[quality]
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: this.preset.antialias, powerPreference: 'high-performance', stencil: false })
    this.gl.outputColorSpace = THREE.SRGBColorSpace
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = this.preset.exposure
    this.gl.shadowMap.type = this.preset.shadowFilter
    this.environment = createEnvironment(this.gl)
    this.applyQuality(quality)
    window.addEventListener('resize', () => this.resize())
  }

  get shadowMapSize(): number {
    return this.preset.shadowMap
  }

  /** Current internal render scale, exposed for diagnostics. */
  get scale(): number {
    return this.renderScale
  }

  private targetRatio(): number {
    return Math.min(window.devicePixelRatio || 1, this.preset.pixelRatio)
  }

  applyQuality(quality: Quality): void {
    this.preset = QUALITY_PRESETS[quality]
    this.renderScale = 1
    this.slowFor = 0
    this.fastFor = 0
    this.bloomEnabled = this.preset.bloom
    this.ssaoEnabled = this.preset.ssao
    // Phones on battery saver draw at 60 fps. A 120 Hz screen then does half the work.
    this.frameCap = quality === 'low' && matchMedia('(pointer: coarse)').matches ? 60 : 0
    this.nextFrameAt = 0
    this.lite = quality === 'low'
    this.liteTick = 0
    if (!this.lite) this.restoreLiteMaterials()
    this.gl.toneMappingExposure = this.preset.exposure
    this.gl.shadowMap.enabled = this.preset.shadows
    const shadowType = this.preset.shadowFilter
    if (this.gl.shadowMap.type !== shadowType) {
      this.gl.shadowMap.type = shadowType
      this.gl.shadowMap.needsUpdate = true
      // Shadow map type is part of every shader program; rebuild materials so the change shows at once.
      this.refreshMaterials()
    }
    this.gl.setPixelRatio(this.targetRatio())
    this.bloom?.dispose()
    this.ssao?.dispose()
    this.composer?.dispose()
    this.composer = undefined
    this.bloom = undefined
    this.ssao = undefined
    this.composerKey = ''
    this.resize()
  }

  private adapt(now: number): void {
    if (!this.lastFrameAt) {
      this.lastFrameAt = now
      return
    }
    const delta = (now - this.lastFrameAt) / 1000
    this.lastFrameAt = now
    if (delta <= 0 || delta > 1.2) {
      this.slowFor = 0
      return
    }
    if (document.visibilityState && document.visibilityState !== 'visible') {
      this.slowFor = 0
      return
    }
    this.frameTime += (Math.min(delta, 0.4) - this.frameTime) * 0.12
    if (this.frameTime > 1 / 40) {
      this.slowFor += Math.min(delta, 0.5)
      this.fastFor = 0
    } else if (this.frameTime < 1 / 57) {
      this.fastFor += delta
      this.slowFor = 0
    } else {
      this.slowFor = 0
      this.fastFor = 0
    }
    if (this.slowFor > 1.4) {
      if (this.ssaoEnabled && this.preset.ssao) {
        // Drop SSAO first; it is expensive.
        this.ssaoEnabled = false
        this.slowFor = 0
        this.ssao?.dispose()
        this.composer?.dispose()
        this.composer = undefined
        this.ssao = undefined
        this.composerKey = ''
      } else if (this.bloomEnabled && this.preset.bloom) {
        // Drop the expensive bloom pass before the picture loses sharpness.
        this.bloomEnabled = false
        this.slowFor = 0
        this.bloom?.dispose()
        this.composer?.dispose()
        this.composer = undefined
        this.bloom = undefined
        this.composerKey = ''
      } else if (this.renderScale > Renderer.MIN_SCALE) {
        this.renderScale = Math.max(Renderer.MIN_SCALE, this.renderScale * 0.85)
        this.slowFor = 0
        this.fastFor = 0
        this.gl.setPixelRatio(this.targetRatio() * this.renderScale)
        this.resize()
      } else if (this.gl.shadowMap.enabled) {
        // Last resort on weak devices: turn shadows off so the game stays playable.
        this.gl.shadowMap.enabled = false
        this.slowFor = 0
        this.refreshMaterials()
      }
    } else if (this.fastFor > 2 && this.renderScale < 1) {
      this.renderScale = Math.min(1, this.renderScale + 0.1)
      this.fastFor = 0
      this.gl.setPixelRatio(this.targetRatio() * this.renderScale)
      this.resize()
    }
  }

  /** Build (or reuse) a cheap lit copy of a PBR material. Colour objects are shared so game-side
   *  tints show on both; scalar values are synced each few frames in `syncLiteMaterials`. */
  private cheapMaterial(source: THREE.Material): THREE.MeshLambertMaterial {
    let cheap = this.cheapByOriginal.get(source)
    if (!cheap) {
      cheap = new THREE.MeshLambertMaterial()
      this.copyCheapValues(source as THREE.MeshStandardMaterial, cheap)
      this.cheapByOriginal.set(source, cheap)
    }
    return cheap
  }

  private copyCheapValues(source: THREE.MeshStandardMaterial, cheap: THREE.MeshLambertMaterial): void {
    cheap.color = source.color
    cheap.emissive = source.emissive
    cheap.emissiveIntensity = source.emissiveIntensity
    cheap.emissiveMap = source.emissiveMap ?? null
    cheap.map = source.map ?? null
    cheap.alphaMap = source.alphaMap ?? null
    cheap.aoMap = source.aoMap ?? null
    cheap.lightMap = source.lightMap ?? null
    cheap.vertexColors = source.vertexColors
    cheap.transparent = source.transparent
    cheap.opacity = source.opacity
    cheap.alphaTest = source.alphaTest
    cheap.side = source.side
    cheap.depthWrite = source.depthWrite
    cheap.depthTest = source.depthTest
    cheap.blending = source.blending
    cheap.flatShading = source.flatShading
    cheap.fog = source.fog
    cheap.toneMapped = source.toneMapped
    cheap.wireframe = source.wireframe
    cheap.polygonOffset = source.polygonOffset
    cheap.polygonOffsetFactor = source.polygonOffsetFactor
    cheap.polygonOffsetUnits = source.polygonOffsetUnits
    cheap.visible = source.visible
    cheap.name = source.name
  }

  private applyLiteMaterials(scene: THREE.Scene): void {
    this.liteScene = scene
    scene.traverse(object => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh || !mesh.material || Array.isArray(mesh.material)) return
      const material = mesh.material as THREE.MeshStandardMaterial
      if (!material.isMeshStandardMaterial && !(material as unknown as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return
      const cheap = this.cheapMaterial(material)
      if (mesh.material !== cheap) mesh.material = cheap
    })
  }

  /** Push animated material values (lamp glow, fades) from the originals to the cheap copies. */
  private syncLiteMaterials(): void {
    for (const [source, cheap] of this.cheapByOriginal) {
      const s = source as THREE.MeshStandardMaterial
      if (cheap.opacity !== s.opacity || cheap.transparent !== s.transparent) {
        cheap.opacity = s.opacity
        cheap.transparent = s.transparent
      }
      if (cheap.emissiveIntensity !== s.emissiveIntensity) cheap.emissiveIntensity = s.emissiveIntensity
      if (cheap.visible !== s.visible) cheap.visible = s.visible
      if (cheap.map !== (s.map ?? null)) cheap.map = s.map ?? null
      if (cheap.emissiveMap !== (s.emissiveMap ?? null)) cheap.emissiveMap = s.emissiveMap ?? null
      if (cheap.side !== s.side) cheap.side = s.side
    }
  }

  /** Undo the cheap material swap when the player returns to a higher quality tier. */
  private restoreLiteMaterials(): void {
    if (!this.liteScene || this.cheapByOriginal.size === 0) return
    const originalByCheap = new Map<THREE.Material, THREE.Material>()
    for (const [original, cheap] of this.cheapByOriginal) originalByCheap.set(cheap, original)
    this.liteScene.traverse(object => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh || !mesh.material || Array.isArray(mesh.material)) return
      const original = originalByCheap.get(mesh.material)
      if (original) mesh.material = original
    })
  }

  /** Shader programs bake in shadow settings, so materials must reload when shadows change. */
  private refreshMaterials(): void {
    this.lastScene?.traverse(object => {
      const mesh = object as THREE.Mesh
      if (!mesh.material) return
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.needsUpdate = true
    })
  }

  private ensureComposer(scene: THREE.Scene, camera: THREE.PerspectiveCamera): EffectComposer | undefined {
    const wantsBloom = this.preset.bloom && this.bloomEnabled
    const wantsSsao = this.preset.ssao && this.ssaoEnabled
    const wantsGrade = this.preset.grading
    if (!wantsBloom && !wantsSsao && !wantsGrade) return undefined
    const key = `${wantsBloom ? 1 : 0}${wantsSsao ? 1 : 0}${wantsGrade ? 1 : 0}`
    if (this.composer && this.scene === scene && this.camera === camera && this.composerKey === key) return this.composer
    this.scene = scene
    this.camera = camera
    this.composerKey = key
    this.bloom?.dispose()
    this.ssao?.dispose()
    this.composer?.dispose()
    this.bloom = undefined
    this.ssao = undefined
    const size = this.gl.getSize(new THREE.Vector2())
    // A multisampled target keeps edges clean while the bloom and grading passes run.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.preset.antialias ? 4 : 0 })
    this.composer = new EffectComposer(this.gl, target)
    this.composer.addPass(new RenderPass(scene, camera))
    if (wantsSsao) {
      this.ssao = new SSAOPass(scene, camera, size.x, size.y)
      this.ssao.kernelRadius = 6
      this.ssao.minDistance = 0.005
      this.ssao.maxDistance = 0.12
      this.composer.addPass(this.ssao)
    }
    if (wantsBloom) {
      this.bloom = new UnrealBloomPass(size, this.preset.bloomStrength, this.preset.bloomRadius, this.preset.bloomThreshold)
      this.composer.addPass(this.bloom)
    }
    this.composer.addPass(new OutputPass())
    if (wantsGrade) {
      const grade = new ShaderPass(ColorGradeShader)
      grade.uniforms.saturation.value = this.preset.saturation
      grade.uniforms.contrast.value = this.preset.contrast
      grade.uniforms.temperature.value = this.preset.temperature
      grade.uniforms.vignette.value = this.preset.vignette
      this.composer.addPass(grade)
    }
    this.composer.setPixelRatio(this.gl.getPixelRatio())
    this.composer.setSize(size.x, size.y)
    return this.composer
  }

  private tuneTextures(scene: THREE.Scene): void {
    const level = this.preset.anisotropy
    if (this.tunedScenes.get(scene) === level) return
    this.tunedScenes.set(scene, level)
    // Cap anisotropic filtering: 4 samples stay sharp at a distance for half the texture cost of 8.
    const max = Math.min(level, this.gl.capabilities.getMaxAnisotropy())
    const keys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'bumpMap', 'alphaMap'] as const
    scene.traverse(object => {
      const mesh = object as THREE.Mesh
      if (!mesh.material) return
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
              for (const material of materials) {
        const record = material as unknown as Record<string, THREE.Texture | undefined>
        if ((material as THREE.MeshStandardMaterial).isMeshStandardMaterial || (material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
          const m = material as THREE.MeshStandardMaterial
          if (typeof m.envMapIntensity === 'number') m.envMapIntensity = Math.max(m.envMapIntensity ?? 1, 1.35)
        }
        for (const key of keys) {
          const texture = record[key]
          if (texture && texture.isTexture && texture.anisotropy !== max) {
            texture.anisotropy = max
            texture.needsUpdate = true
          }
        }
      }
    })
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    this.gl.setSize(w, h, false)
    if (this.composer) {
      this.composer.setPixelRatio(this.gl.getPixelRatio())
      this.composer.setSize(w, h)
    }
    if (this.camera) {
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
    }
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const now = performance.now()
    if (this.frameCap) {
      if (now < this.nextFrameAt - 2) return
      this.nextFrameAt = Math.max(now, this.nextFrameAt + 1000 / this.frameCap)
    }
    this.adapt(now)
    this.lastScene = scene
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    if (Math.abs(camera.aspect - w / h) > 1e-3) {
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    if (!scene.environment && this.environment) {
      scene.environment = this.environment
      scene.environmentIntensity = this.preset.envIntensity
    } else if (scene.environment === this.environment && scene.environmentIntensity !== this.preset.envIntensity) {
      scene.environmentIntensity = this.preset.envIntensity
    }
    this.tuneTextures(scene)
    if (this.lite) {
      // Re-scan every 15 frames so objects made during play (new shoppers, stock) also get cheap materials.
      if ((this.liteTick++ % 15) === 0) this.applyLiteMaterials(scene)
      else this.syncLiteMaterials()
    }
    if (this.gl.shadowMap.enabled) {
      // The sun never moves, so refresh the shadow map every second frame only. Moving shoppers
      // still cast shadows; the map is one frame behind, which the eye cannot see.
      this.gl.shadowMap.autoUpdate = false
      this.gl.shadowMap.needsUpdate = (this.shadowFrame++ & 1) === 0
    }
    const composer = this.ensureComposer(scene, camera)
    if (composer) composer.render()
    else this.gl.render(scene, camera)
  }
}
