import { describe, expect, it, vi } from 'vitest'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Game } from '../src/game/game'
import type { Audio } from '../src/engine/audio'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'

describe('shopper queue geometry', () => {
  it('assigns unique reachable slots for a seven-shopper crowd', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    game.start()
    const state = game as unknown as { shoppers: any[]; spawnShopper: () => void; refreshQueuePositions: () => void; updateShoppers: (dt: number) => void; stockReservations: Map<string, number>; nextQueueCustomer: (excluding?: any) => any; cashierSeconds: number; activeCustomer: any }
    for (let i = 0; i < 7; i++) {
      state.spawnShopper()
      state.stockReservations.clear()
    }
    expect(state.shoppers).toHaveLength(7)
    state.shoppers.forEach((shopper, index) => {
      shopper.phase = 'queue'
      shopper.items = ['rice']
      shopper.lane = index % 2 === 0 ? -3.4 : 3.4
      shopper.queueSlot = Math.floor(index / 2)
      shopper.target.copy(shopper.root.position)
      shopper.path = [shopper.target.clone()]
      shopper.pathIndex = 0
    })
    state.refreshQueuePositions()
    const keys = state.shoppers.map(shopper => `${shopper.lane}:${shopper.target.x.toFixed(2)}:${shopper.target.z.toFixed(2)}`)
    expect(new Set(keys).size).toBe(state.shoppers.length)
    expect(state.shoppers.every(shopper => Math.abs(shopper.target.x) === 3.4 && shopper.target.z >= 8.65 && shopper.target.z <= 12.4)).toBe(true)
    expect(state.shoppers.every(shopper => shopper.path.length > 0 && shopper.path[shopper.path.length - 1].distanceTo(shopper.target) < 0.6)).toBe(true)
    expect(state.nextQueueCustomer()).toBe(state.shoppers[0])
    expect(state.nextQueueCustomer(state.shoppers[0])).toBe(state.shoppers[1])

    const stranded = state.shoppers[0]
    stranded.path = []
    stranded.pathIndex = 0
    stranded.repathCooldown = 0
    state.updateShoppers(0.1)
    expect(stranded.path.length).toBeGreaterThan(0)

    // Simulate both checkout lanes reaching their front positions together.
    for (const shopper of state.shoppers) {
      shopper.root.position.copy(shopper.target)
      shopper.timer = 0.01
    }
    state.cashierSeconds = 1
    state.activeCustomer = state.shoppers[0]
    state.updateShoppers(0.1)
    expect(state.shoppers[0].phase).toBe('leave')
    expect(state.shoppers[1].phase).toBe('leave')
    expect(state.activeCustomer).toBe(state.shoppers[2])
  })
})
