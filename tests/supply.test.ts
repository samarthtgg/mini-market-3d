import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Game, products } from '../src/game/game'
import type { Audio } from '../src/engine/audio'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'

const originalDocument = globalThis.document
const originalQuantities = products.map(product => product.qty)

afterEach(() => {
  vi.restoreAllMocks()
  products.forEach((product, index) => { product.qty = originalQuantities[index] })
  if (originalDocument) Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument })
  else Reflect.deleteProperty(globalThis, 'document')
})

describe('shop progression and supplier deliveries', () => {
  it('starts small, buys and repositions fixtures, matches stock to displays, and lets the player throw and recover a product', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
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
    const toast = vi.fn()
    const game = new Game(renderer, input, audio, () => undefined, toast)
    game.start()

    const state = game as unknown as {
      player: THREE.Vector3; cash: number; yaw: number; interact: () => void
      fixtures: { id: string; mesh: THREE.Group; displayCount: number }[]
      deliveries: { id: string; qty: number; mesh: THREE.Group }[]
      droppedPackages: { id: string; qty: number; mesh: THREE.Group }[]
      droppedFixtures: { id: string; mesh: THREE.Group; x: number; z: number; yaw: number; displayCount: number }[]
      thrownFixtures: { id: string; mesh: THREE.Group; velocity: THREE.Vector3; age: number; displayCount: number }[]
      updateThrownPackages: (dt: number) => void
      previewFixture?: { valid: boolean }
    }
    expect(game.getStats().cash).toBe(250)
    expect(game.getStats().fixtures.find(fixture => fixture.id === 'shelf')?.placed).toBe(1)
    expect(game.getStats().fixtures.find(fixture => fixture.id === 'fridge')?.placed).toBe(0)
    expect(game.getStats().stock.find(product => product.id === 'rice')?.qty).toBe(4)
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(0)

    // Open the supplier terminal. A chilled fixture can't be ordered without funds.
    state.player.set(-11, 0, -10.2)
    state.interact()
    game.buyFixture('fridge')
    expect(state.cash).toBe(250)
    expect(game.getStats().carryingFixture).toBeNull()

    // Simulate earned sales, then buy a produce stand and place it in a clear spot.
    state.cash = 1200
    game.buyFixture('produce')
    expect(state.cash).toBe(750)
    expect(game.getStats().computerOpen).toBe(false)
    expect(game.getStats().carryingFixture).toBe('produce')
    state.player.set(13.6, 0, 0)
    state.yaw = -Math.PI / 2
    game.render(0, 0.016)
    expect(state.previewFixture?.valid).toBe(false)
    state.interact()
    expect(game.getStats().carryingFixture).toBe('produce')
    state.player.set(5, 0, 0)
    game.render(0, 0.016)
    expect(state.previewFixture?.valid).toBe(true)
    state.interact()
    expect(game.getStats().carryingFixture).toBeNull()
    expect(game.getStats().fixtures.find(fixture => fixture.id === 'produce')?.placed).toBe(1)

    // Buy a fruit shipment. It appears at the delivery point and cannot be stocked on a grocery shelf.
    state.player.set(-11, 0, -10.2)
    state.interact()
    game.orderDelivery('banana')
    expect(game.getStats().cash).toBe(654)
    expect(game.getStats().deliveries).toEqual([{ id: 'banana', qty: 6 }])
    expect(game.scene.children).toContain(state.deliveries[0].mesh)
    game.closeComputer()
    state.player.set(10.6, 0, 11.6)
    state.interact()
    expect(game.getStats().carrying).toEqual({ id: 'banana', qty: 6 })
    state.player.set(0, 0, -2.3)
    state.interact()
    expect(game.getStats().carrying?.id).toBe('banana')
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(0)

    // Stock it on the placed produce stand.
    state.player.set(8, 0, 0)
    state.interact()
    expect(game.getStats().carrying).toBeNull()
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(6)

    // Throw another parcel, recover it, then stock it again.
    state.player.set(-11, 0, -10.2)
    state.interact()
    game.orderDelivery('banana')
    game.closeComputer()
    state.player.set(10.6, 0, 11.6)
    expect(game.getStats().deliveries).toHaveLength(1)
    state.interact()
    game.placeOrThrow()
    expect(game.getStats().carrying).toBeNull()
    expect(state.droppedPackages).toHaveLength(1)

    // Dropped units still reserve capacity, even while another parcel is waiting at the delivery point.
    state.player.set(-11, 0, -10.2)
    state.interact()
    game.orderDelivery('banana')
    expect(game.getStats().cash).toBe(462)
    expect(game.getStats().deliveries).toEqual([{ id: 'banana', qty: 6 }])
    game.orderDelivery('banana')
    expect(game.getStats().cash).toBe(462)
    expect(game.getStats().deliveries).toEqual([{ id: 'banana', qty: 6 }])
    game.closeComputer()

    state.player.set(12.1, 0, 11.6)
    state.interact()
    expect(game.getStats().carrying?.qty).toBe(6)
    state.player.set(8, 0, 0)
    state.interact()
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(12)
    state.player.set(10.6, 0, 11.6)
    state.interact()
    state.player.set(8, 0, 0)
    state.interact()
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(18)

    // Fixtures can be thrown and recovered, preserving any products displayed on them.
    const stand = state.fixtures.find(fixture => fixture.id === 'produce')!
    const stockedProducts = stand.displayCount
    state.interact()
    expect(game.getStats().carryingFixture).toBe('produce')
    game.placeOrThrow()
    expect(game.getStats().carryingFixture).toBeNull()
    expect(state.thrownFixtures).toHaveLength(1)
    for (let frame = 0; frame < 100 && !state.droppedFixtures.length; frame++) state.updateThrownPackages(0.05)
    expect(state.droppedFixtures).toHaveLength(1)
    state.player.set(state.droppedFixtures[0].x, 0, state.droppedFixtures[0].z)
    state.interact()
    expect(game.getStats().carryingFixture).toBe('produce')

    // A fixture can be moved without losing the products already on it.
    state.player.set(-5, 0, 0)
    state.yaw = Math.PI / 2
    game.render(0, 0.016)
    expect(state.previewFixture?.valid).toBe(true)
    state.interact()
    expect(game.getStats().fixtures.find(fixture => fixture.id === 'produce')?.placed).toBe(1)
    expect(state.fixtures.find(fixture => fixture.id === 'produce')?.displayCount).toBe(stockedProducts)

    // With ₹48 left, bread offers the affordable quantity; overflow stays in the carried box.
    state.cash = 48
    state.player.set(-11, 0, -10.2)
    state.interact()
    game.orderDelivery('bread')
    expect(game.getStats().cash).toBe(8)
    expect(game.getStats().deliveries).toEqual([{ id: 'bread', qty: 2 }])
    expect(game.scene.children).toContain(state.deliveries[0].mesh)
    game.closeComputer()
    state.player.set(10.6, 0, 11.6)
    state.interact()
    products.find(product => product.id === 'bread')!.qty = 17
    state.player.set(0, 0, -2.3)
    state.interact()
    expect(game.getStats().stock.find(product => product.id === 'bread')?.qty).toBe(18)
    expect(game.getStats().carrying).toEqual({ id: 'bread', qty: 1 })
    expect(audio.play).toHaveBeenCalled()
    expect(toast).toHaveBeenCalled()
  })

  it('toggles the shop board, routes shoppers around checkout fixtures, and shows purchased goods in baskets and on the counter', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) },
    })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const move = { x: 0, y: 0 }
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const audio = { play: vi.fn() } as unknown as Audio
    const game = new Game(renderer, input, audio, () => undefined, vi.fn())
    const state = game as unknown as {
      shopOpen: boolean; spawn: number; shoppers: any[]; player: THREE.Vector3; yaw: number; avatarYaw: number
      spawnShopper: () => void; setShopperTarget: (shopper: any, x: number, z: number) => void; interact: () => void
      segmentClear: (a: THREE.Vector3, b: THREE.Vector3) => boolean; scan: (shopper: any) => void
      fixtures: { displayedProducts: { id: string; mesh: THREE.Group }[] }[]
    }

    expect(game.getStats().shopOpen).toBe(false)
    expect(context.fillText).toHaveBeenCalledWith('CLOSED', 320, 132)
    game.start()
    expect(game.getStats().shopOpen).toBe(true)
    expect(context.fillText).toHaveBeenCalledWith('OPEN', 320, 132)
    state.player.set(13.1, 0, 12.3)
    state.interact()
    expect(game.getStats().shopOpen).toBe(false)
    state.player.set(12.1, 0, 11.6)
    state.interact()
    expect(game.getStats().shopOpen).toBe(false)
    state.player.set(13.1, 0, 12.3)
    state.interact()
    expect(game.getStats().shopOpen).toBe(true)
    game.toggleShop()
    expect(game.getStats().shopOpen).toBe(false)
    state.spawn = 0
    game.step(0.1)
    expect(state.shoppers).toHaveLength(0)
    game.toggleShop()
    state.spawn = 100
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.root.position.set(-3.4, 0, 4)
    state.setShopperTarget(shopper, -3.4, 8.65)
    expect(state.segmentClear(shopper.root.position, shopper.target)).toBe(false)
    let previous = shopper.root.position.clone()
    for (const waypoint of shopper.path) {
      expect(state.segmentClear(previous, waypoint)).toBe(true)
      previous = waypoint
    }

    shopper.phase = 'shop'
    shopper.items = ['rice', 'masala']
    shopper.timer = 0.01
    game.step(0.02)
    expect(shopper.phase).toBe('queue')
    expect(shopper.basketProducts).toHaveLength(2)
    expect(shopper.basket.children.length).toBeGreaterThan(5)
    expect(game.getStats().stock.find(product => product.id === 'rice')?.qty).toBe(3)
    expect(state.fixtures[0].displayedProducts.filter(item => item.id === 'rice')).toHaveLength(3)

    state.scan(shopper)
    expect(shopper.scannedProducts).toHaveLength(1)
    expect(game.scene.children).toContain(shopper.scannedProducts[0])
    state.scan(shopper)
    expect(shopper.phase).toBe('leave')
    expect(shopper.scannedProducts).toHaveLength(2)
    expect(shopper.scannedProducts.every((mesh: THREE.Group) => game.scene.children.includes(mesh))).toBe(true)

    state.player.set(0, 0, 9)
    state.yaw = 0
    state.avatarYaw = 0
    move.y = 1
    game.step(0.1)
    expect(state.avatarYaw).toBeGreaterThan(1.5)
    expect(state.avatarYaw).toBeLessThan(Math.PI)
  })
})
