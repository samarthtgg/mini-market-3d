import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Game } from '../src/game/game'
import type { Audio } from '../src/engine/audio'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'

const originalDocument = globalThis.document

afterEach(() => {
  vi.restoreAllMocks()
  if (originalDocument) Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument })
  else Reflect.deleteProperty(globalThis, 'document')
})

describe('supplier deliveries', () => {
  it('orders a parcel, picks it up, and only stocks the matching shelf', () => {
    const context = {
      fillStyle: '', font: '', textAlign: '',
      fillRect: vi.fn(), fillText: vi.fn(),
    }
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) },
    })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)

    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = {
      move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }),
      consume: () => false, held: () => false,
    } as unknown as Input
    const audio = { play: vi.fn() } as unknown as Audio
    const game = new Game(renderer, input, audio, () => undefined, () => undefined)
    game.start()

    const state = game as unknown as { player: THREE.Vector3; cash: number; deliveries: { mesh: THREE.Group }[]; interact: () => void }
    state.player.set(-11, 0, -10.2)
    state.interact()
    expect(game.getStats().computerOpen).toBe(true)

    game.orderDelivery('banana')
    expect(game.getStats().cash).toBe(1704)
    expect(game.getStats().deliveries).toEqual([{ id: 'banana', qty: 6 }])
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(12)
    expect(game.scene.children).toContain(state.deliveries[0].mesh)

    state.player.set(10.6, 0, 11.6)
    state.interact()
    expect(game.getStats().carrying).toEqual({ id: 'banana', qty: 6 })
    expect(game.getStats().deliveries).toHaveLength(0)

    state.player.set(-3.5, 0, -3.8)
    state.interact()
    expect(game.getStats().carrying?.id).toBe('banana')
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(12)

    state.player.set(-9.1, 0, -2)
    state.interact()
    expect(game.getStats().carrying).toBeNull()
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(18)
    expect(audio.play).toHaveBeenCalled()

    state.cash = 48
    state.player.set(-11, 0, -10.2)
    state.interact()
    game.orderDelivery('banana')
    expect(game.getStats().cash).toBe(0)
    expect(game.getStats().deliveries).toEqual([{ id: 'banana', qty: 3 }])
    expect(game.scene.children).toContain(state.deliveries[0].mesh)
  })
})
