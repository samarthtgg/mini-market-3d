import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Game, products } from '../src/game/game'
import { parseGameSave } from '../src/game/persistence'
import type { Audio } from '../src/engine/audio'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'

const originalDocument = globalThis.document
const originalStorage = globalThis.localStorage
const originalQuantities = products.map(product => product.qty)

afterEach(() => {
  vi.restoreAllMocks()
  products.forEach((product, index) => { product.qty = originalQuantities[index] })
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: originalStorage }); else Reflect.deleteProperty(globalThis, 'localStorage')
  if (originalDocument) Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument })
  else Reflect.deleteProperty(globalThis, 'document')
})

function createGame(): Game {
  const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
  vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
  const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
  const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
  const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
  game.start()
  return game
}

type TestState = {
  cash: number; upstairs: boolean; computerOpen: boolean; player: THREE.Vector3; yaw: number
  firstFloor?: THREE.Group; upstairsObstacles: { x: number; z: number; w: number; d: number }[]
  fixtures: { id: string; x: number; z: number; yaw: number; upper?: boolean; mesh: THREE.Group; displayedProducts: unknown[] }[]
  shoppers: any[]
  interact: () => void; unlockFirstFloor: () => boolean; enterFirstFloor: () => void; spawnShopper: () => void
  startUpperShopping: (shopper: any) => void; updateShoppers: (dt: number) => void
  addShelfProducts: (product: any, amount: number, fixture: any) => void
  addPlacedFixture: (id: string, x: number, z: number, yaw: number, mesh?: any, displayCount?: number, displayedProducts?: unknown[], house?: boolean, upper?: boolean) => any
  persistGameState: () => void
}

describe('second floor showroom', () => {
  it('starts empty, lets the player place and stock a shelf there, and keeps it in the save', () => {
    const mem = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => mem.get(key) ?? null, setItem: (key: string, value: string) => { mem.set(key, value) } } })
    const game = createGame()
    const state = game as unknown as TestState
    state.cash = 6500
    expect(game.unlockFirstFloor()).toBe(true)
    state.enterFirstFloor()
    expect(state.upstairs).toBe(true)
    // Only the stair landing rail remains fixed; no showroom display obstacles block the floor.
    expect(state.upstairsObstacles).toEqual([])

    state.computerOpen = true
    game.buyFixture('shelf')
    state.player.set(26, 0, 2.6)
    state.yaw = 0
    game.render(0, 0.016)
    state.interact()
    expect(game.getStats().carryingFixture).toBeNull()
    const shelf = state.fixtures.find(fixture => fixture.upper)
    expect(shelf).toBeDefined()
    expect(shelf!.x).toBeGreaterThan(20)
    expect(shelf!.mesh.parent).toBe(state.firstFloor)
    expect(state.upstairsObstacles).toHaveLength(1)

    const rice = products.find(product => product.id === 'rice')!
    state.addShelfProducts(rice, 2, shelf!)
    expect(shelf!.displayedProducts).toHaveLength(2)

    state.persistGameState()
    const save = parseGameSave(mem.get('marketday.game.v1') ?? null)
    expect(save?.fixtures.find(fixture => fixture.upper)).toMatchObject({ id: 'shelf', upper: true })
  })

  it('sends shoppers upstairs to take products from a stocked second-floor shelf', () => {
    const game = createGame()
    const state = game as unknown as TestState
    state.cash = 6500
    game.unlockFirstFloor()
    state.enterFirstFloor()
    const shelf = state.addPlacedFixture('shelf', 26, 0, 0, undefined, 0, [], false, true)
    const rice = products.find(product => product.id === 'rice')!
    state.addShelfProducts(rice, 2, shelf)
    const stockBefore = rice.qty, displayedBefore = shelf.displayedProducts.length

    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.profile.returnChance = 0
    state.startUpperShopping(shopper)
    expect(shopper.phase).toBe('upstairs')
    expect(shopper.root.parent).toBe(state.firstFloor)

    for (let frame = 0; frame < 700 && shopper.phase === 'upstairs'; frame++) state.updateShoppers(0.1)

    expect(shopper.phase).not.toBe('upstairs')
    expect(shopper.items).toContain('rice')
    expect(rice.qty).toBe(stockBefore - 1)
    expect(shelf.displayedProducts.length).toBe(displayedBefore - 1)
    expect(shopper.root.parent).toBe(game.scene)
  })
})
