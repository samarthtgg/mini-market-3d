import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Quality } from './save'

type Preset = { pixelRatio: number; shadows: boolean; shadowMap: number; bloom: boolean; antialias: boolean; bloomStrength: number; bloomRadius: number; bloomThreshold: number; envIntensity: number; exposure: number }
export const QUALITY_PRESETS: Record<Quality, Preset> = {
  low: { pixelRatio: 1.25, shadows: false, shadowMap: 512, bloom: false, antialias: true, bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1, envIntensity: 0.34, exposure: 0.95 },
  medium: { pixelRatio: 1.5, shadows: true, shadowMap: 1024, bloom: false, antialias: true, bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1, envIntensity: 0.46, exposure: 1.0 },
  high: { pixelRatio: 2, shadows: true, shadowMap: 4096, bloom: true, antialias: true, bloomStrength: 0.44, bloomRadius: 0.34, bloomThreshold: 1.08, envIntensity: 0.62, exposure: 1.06 },
}

/** Pick a starting quality from device hints; the player can override it in Settings. */
export function suggestQuality(): Quality {
  const coarse = matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency ?? 4
  if (coarse || cores <= 4) return 'medium'
  return 'high'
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
  private preset: Preset
  private scene?: THREE.Scene
  private camera?: THREE.PerspectiveCamera
  private environment?: THREE.Texture
  private renderScale = 1
  private frameTime = 1 / 60
  private lastFrameAt = 0
  private slowFor = 0
  private fastFor = 0
  private bloomEnabled = true
  private readonly tunedScenes = new WeakSet<THREE.Scene>()
  private static readonly MIN_SCALE = 0.85

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality) {
    this.preset = QUALITY_PRESETS[quality]
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: this.preset.antialias, powerPreference: 'high-performance', stencil: false })
    this.gl.outputColorSpace = THREE.SRGBColorSpace
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = this.preset.exposure
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap
    const pmrem = new THREE.PMREMGenerator(this.gl)
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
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
    this.gl.toneMappingExposure = this.preset.exposure
    this.gl.shadowMap.enabled = this.preset.shadows
    this.gl.setPixelRatio(this.targetRatio())
    this.bloom?.dispose()
    this.composer?.dispose()
    this.composer = undefined
    this.bloom = undefined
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
    if (this.slowFor > 0.9) {
      if (this.bloomEnabled && this.preset.bloom) {
        // Drop the expensive bloom pass before the picture loses sharpness.
        this.bloomEnabled = false
        this.slowFor = 0
        this.bloom?.dispose()
        this.composer?.dispose()
        this.composer = undefined
        this.bloom = undefined
      } else if (this.renderScale > Renderer.MIN_SCALE) {
        this.renderScale = Math.max(Renderer.MIN_SCALE, this.renderScale * 0.92)
        this.slowFor = 0
        this.fastFor = 0
        this.gl.setPixelRatio(this.targetRatio() * this.renderScale)
        this.resize()
      }
    } else if (this.fastFor > 3 && this.renderScale < 1) {
      this.renderScale = Math.min(1, this.renderScale + 0.05)
      this.fastFor = 0
      this.gl.setPixelRatio(this.targetRatio() * this.renderScale)
      this.resize()
    }
  }

  private ensureComposer(scene: THREE.Scene, camera: THREE.PerspectiveCamera): EffectComposer | undefined {
    if (!this.preset.bloom || !this.bloomEnabled) return undefined
    if (this.composer && this.scene === scene && this.camera === camera) return this.composer
    this.scene = scene
    this.camera = camera
    const size = this.gl.getSize(new THREE.Vector2())
    // A multisampled target keeps edges clean while the bloom pass runs.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.preset.antialias ? 4 : 0 })
    this.composer = new EffectComposer(this.gl, target)
    this.composer.addPass(new RenderPass(scene, camera))
    this.bloom = new UnrealBloomPass(size, this.preset.bloomStrength, this.preset.bloomRadius, this.preset.bloomThreshold)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.composer.setPixelRatio(this.gl.getPixelRatio())
    this.composer.setSize(size.x, size.y)
    return this.composer
  }

  private tuneTextures(scene: THREE.Scene): void {
    if (this.tunedScenes.has(scene)) return
    this.tunedScenes.add(scene)
    const max = Math.min(8, this.gl.capabilities.getMaxAnisotropy())
    const keys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'bumpMap', 'alphaMap'] as const
    scene.traverse(object => {
      const mesh = object as THREE.Mesh
      if (!mesh.material) return
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of materials) {
        const record = material as unknown as Record<string, THREE.Texture | undefined>
        for (const key of keys) {
          const texture = record[key]
          if (texture && texture.isTexture && texture.anisotropy < max) {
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
    this.adapt(performance.now())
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
    const composer = this.ensureComposer(scene, camera)
    if (composer) composer.render()
    else this.gl.render(scene, camera)
  }
}
