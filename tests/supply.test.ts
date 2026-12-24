import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { AVATAR_MODEL_FORWARD_YAW, Game, headingFromVelocity, inPlaceAvatarClips, products, shouldSuppressVeryHighDemand } from '../src/game/game'
import { createShopperProfile } from '../src/game/customer-ai'
import type { Audio } from '../src/engine/audio'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'

const originalDocument = globalThis.document
const originalQuantities = products.map(product => product.qty)
const originalPrices = products.map(product => product.price)
const originalStorage = globalThis.localStorage

afterEach(() => {
  vi.restoreAllMocks()
  products.forEach((product, index) => { product.qty = originalQuantities[index]; product.price = originalPrices[index] })
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: originalStorage }); else Reflect.deleteProperty(globalThis, 'localStorage')
  if (originalDocument) Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument })
  else Reflect.deleteProperty(globalThis, 'document')
})

describe('avatar locomotion clips', () => {
  it('removes baked root translation and rotation while preserving limb animation and source clips', () => {
    const rootMove = new THREE.VectorKeyframeTrack('Root.position', [0, 1], [0, 0, 0, 0, 0, -1])
    const rootTurn = new THREE.QuaternionKeyframeTrack('Root.quaternion', [0, 1], [0, 0, 0, 1, 0, .7, 0, .7])
    const limb = new THREE.QuaternionKeyframeTrack('Arm.quaternion', [0, 1], [0, 0, 0, 1, .2, 0, 0, .98])
    const clip = new THREE.AnimationClip('walk', 1, [rootMove, rootTurn, limb])
    const [inPlace] = inPlaceAvatarClips([clip])
    expect(inPlace.tracks.map(track => track.name)).toEqual(['Arm.quaternion'])
    expect(clip.tracks).toHaveLength(3)
    expect(inPlace.tracks[0].values).toEqual(limb.values)
  })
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
      player: THREE.Vector3; playerMesh: THREE.Group; firstPersonCarryRig: THREE.Group; cash: number; yaw: number; interact: () => void
      carrying?: { id: string; qty: number; mesh: THREE.Group }; carryHands?: THREE.Group
      fixtures: { id: string; mesh: THREE.Group; displayCount: number; x: number; z: number }[]
      deliveries: { id: string; qty: number; mesh: THREE.Group }[]
      droppedPackages: { id: string; qty: number; mesh: THREE.Group }[]
      droppedFixtures: { id: string; mesh: THREE.Group; x: number; z: number; yaw: number; displayCount: number }[]
      thrownFixtures: { id: string; mesh: THREE.Group; velocity: THREE.Vector3; age: number; displayCount: number }[]
      updateThrownPackages: (dt: number) => void
      previewFixture?: { valid: boolean }; carryMesh?: THREE.Group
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
    game.orderDelivery('banana', 1)
    expect(game.getStats().cash).toBe(654)
    expect(game.getStats().deliveries).toEqual([{ id: 'banana', qty: 6 }])
    expect(game.scene.children).toContain(state.deliveries[0].mesh)
    game.closeComputer()
    state.player.set(4.1, 0, 17.9)
    state.interact()
    expect(game.getStats().carrying).toEqual({ id: 'banana', qty: 6 })
    expect(state.carryMesh?.visible).toBe(true)
    game.render(0, 0.016)
    expect(state.carryMesh?.visible).toBe(true)
    expect(state.carryMesh?.parent).toBe(state.playerMesh)
    game.setCamera()
    game.render(0, 0.016)
    expect(state.playerMesh.visible).toBe(false)
    expect(state.carryMesh?.parent).toBe(state.firstPersonCarryRig)
    expect(state.carryHands?.parent).toBe(state.firstPersonCarryRig)
    expect(state.firstPersonCarryRig.parent).toBe(game.camera)
    expect(game.camera.parent).toBe(game.scene)
    expect(state.carryMesh?.visible).toBe(true)
    expect(state.carryHands?.visible).toBe(true)
    game.camera.aspect = .42
    game.camera.updateProjectionMatrix()
    game.camera.updateWorldMatrix(true, true)
    const boxInCamera = game.camera.worldToLocal(state.carryMesh!.getWorldPosition(new THREE.Vector3()))
    const verticalHalfExtent = .39
    const horizontalHalfExtent = .29
    const visibleHalfHeight = -boxInCamera.z * Math.tan(game.camera.fov * Math.PI / 360)
    const visibleHalfWidth = visibleHalfHeight * game.camera.aspect
    expect(boxInCamera.z).toBeLessThan(-.1)
    expect(Math.abs(boxInCamera.x) + horizontalHalfExtent).toBeLessThan(visibleHalfWidth)
    expect(Math.abs(boxInCamera.y) + verticalHalfExtent).toBeLessThan(visibleHalfHeight)
    for (const arm of state.carryHands!.children) {
      const armInCamera = game.camera.worldToLocal(arm.getWorldPosition(new THREE.Vector3()))
      const armHalfWidth = -armInCamera.z * Math.tan(game.camera.fov * Math.PI / 360) * game.camera.aspect
      expect(armInCamera.z).toBeLessThan(-.1)
      expect(Math.abs(armInCamera.x) + .07).toBeLessThan(armHalfWidth)
    }
    game.setCamera()
    game.render(0, 0.016)
    expect(state.carryMesh?.parent).toBe(state.playerMesh)
    expect(state.carryHands?.parent).toBe(state.playerMesh)
    state.player.set(0, 0, -2.3)
    state.interact()
    expect(game.getStats().carrying?.id).toBe('banana')
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(0)
    expect(game.getStats().stock.some(product => product.category === 'Produce')).toBe(true)
    expect(game.getStats().stock.some(product => product.category === 'Drinks')).toBe(true)

    // Stock one shelf row at a time, keep the open empty carton, then recycle it outside.
    state.player.set(8, 0, 0)
    state.interact()
    expect(game.getStats().carrying).toEqual({ id: 'banana', qty: 0 })
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(6)
    expect(game.getStats().carryingCartonOpen).toBe(true)
    expect(state.carryMesh?.parent).toBe(state.playerMesh)
    state.player.set(-3.2, 0, 18.2)
    expect(game.getStats().cartonBinNearby).toBe(true)
    state.interact()
    expect(game.getStats().carrying).toBeNull()
    expect(state.carryMesh).toBeUndefined()
    expect(state.carryHands).toBeUndefined()

    // Throw another parcel, recover it, then stock it again.
    state.player.set(-11, 0, -10.2)
    state.interact()
    game.orderDelivery('banana', 1)
    game.closeComputer()
    state.player.set(4.1, 0, 17.9)
    expect(game.getStats().deliveries).toHaveLength(1)
    state.interact()
    game.placeOrThrow()
    expect(game.getStats().carrying).toBeNull()
    expect(state.droppedPackages).toHaveLength(1)

    // The new one-box order remains separate from the carton that was dropped earlier.
    state.player.set(-11, 0, -10.2)
    state.interact()
    game.orderDelivery('banana', 1)
    expect(game.getStats().cash).toBe(462)
    expect(game.getStats().deliveries).toEqual([{ id: 'banana', qty: 6 }])
    game.closeComputer()

    state.player.set(4.1, 0, 17.9)
    state.interact()
    expect(game.getStats().carrying?.qty).toBe(6)
    state.player.set(8, 0, 0)
    state.interact()
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(12)
    expect(game.getStats().carrying).toEqual({ id: 'banana', qty: 0 })
    state.player.set(-3.2, 0, 18.2)
    state.interact()
    expect(game.getStats().carrying).toBeNull()
    state.player.set(4.1, 0, 17.9)
    state.interact()
    expect(game.getStats().carrying?.qty).toBe(6)
    state.player.set(8, 0, 0)
    state.interact()
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(18)
    expect(game.getStats().carrying).toEqual({ id: 'banana', qty: 0 })
    state.player.set(-3.2, 0, 18.2)
    state.interact()
    expect(game.getStats().carrying).toBeNull()

    // The product limit is retained after the carton loop is complete.
    expect(game.getStats().stock.find(product => product.id === 'banana')?.qty).toBe(18)
    state.droppedPackages.length = 0
    state.player.set(8, 0, 0)

    // Fixtures can be thrown and recovered, preserving any products displayed on them.
    const stand = state.fixtures.find(fixture => fixture.id === 'produce')!
    state.player.set(stand.x, 0, stand.z)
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

    // One ₹120 bread carton contains six items; row overflow stays in that same carried box.
    state.cash = 120
    state.player.set(-11, 0, -10.2)
    state.interact()
    game.orderDelivery('bread')
    expect(game.getStats().cash).toBe(0)
    expect(game.getStats().deliveries).toEqual([{ id: 'bread', qty: 6 }])
    expect(game.scene.children).toContain(state.deliveries[0].mesh)
    game.closeComputer()
    state.player.set(4.1, 0, 17.9)
    state.interact()
    products.find(product => product.id === 'bread')!.qty = 17
    state.player.set(0, 0, -2.3)
    state.interact()
    expect(game.getStats().stock.find(product => product.id === 'bread')?.qty).toBe(18)
    expect(game.getStats().carrying).toEqual({ id: 'bread', qty: 5 })
    expect(state.carryMesh?.parent).toBe(state.playerMesh)
    expect(audio.play).toHaveBeenCalled()
    expect(toast).toHaveBeenCalled()
  })

  it('orders the exact requested box count, scales price by six items per box, and rejects unaffordable orders without partial delivery', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const toast = vi.fn()
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, toast)
    const state = game as unknown as { player: THREE.Vector3; interact: () => void; cash: number; deliveries: { id: string; qty: number; mesh: THREE.Group }[] }
    state.player.set(-11, 0, -10.2)
    state.interact()
    state.cash = 1000
    products.find(product => product.id === 'bread')!.qty = 0

    game.orderDelivery('bread', 2)
    expect(game.getStats().deliveries).toEqual([{ id: 'bread', qty: 6 }, { id: 'bread', qty: 6 }])
    expect(game.getStats().deliveries[0].id).toBe(game.getStats().deliveries[1].id)
    expect(state.deliveries[0].mesh).not.toBe(state.deliveries[1].mesh)
    expect(game.getStats().cash).toBe(760)
    game.orderDelivery('bread', 99)
    expect(state.deliveries).toHaveLength(2)
    expect(game.getStats().cash).toBe(760)
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Not enough cash for 99 cartons'))

    state.cash = 100000
    const before163 = state.deliveries.length
    game.orderDelivery('bread', 163)
    const order163 = state.deliveries.slice(before163)
    expect(order163).toHaveLength(163)
    expect(order163.every(delivery => delivery.id === 'bread' && delivery.qty === 6)).toBe(true)
    expect(game.getStats().cash).toBe(80440)
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('163 cartons'))

    state.cash = 1000
    products.find(product => product.id === 'salt')!.qty = 0
    game.orderDelivery('salt')
    expect(game.getStats().deliveries.filter(delivery => delivery.id === 'salt')).toHaveLength(12)
    expect(game.getStats().deliveries.filter(delivery => delivery.id === 'salt').reduce((sum, delivery) => sum + delivery.qty, 0)).toBe(72)
    expect(game.getStats().cash).toBe(64)
  })

  it('splits legacy multi-item parcel saves into separate six-item cartons without losing units', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    const state = game as unknown as {
      restoreGame: (save: any) => void
      deliveries: { id: string; qty: number; mesh: THREE.Group }[]
      droppedPackages: { id: string; qty: number; mesh: THREE.Group }[]
      carrying?: { id: string; qty: number; mesh: THREE.Group }
    }
    state.restoreGame({
      version: 1, cash: 500, revenue: 0, served: 0, level: 1, shopOpen: false,
      player: { x: 0, z: 9, yaw: 0, avatarYaw: Math.PI, pitch: 0, camera: 'third' },
      stock: [], fixtures: [], droppedFixtures: [], deliveries: [{ id: 'bread', qty: 1 }, { id: 'bread', qty: 5 }, { id: 'bread', qty: 7 }],
      carrying: { id: 'bread', qty: 8, opened: true }, dropped: [{ id: 'bread', qty: 7, x: 1, z: 2 }], carryingFixture: null,
    })

    expect(state.deliveries.map(parcel => parcel.qty)).toEqual([1, 5, 6, 1])
    expect(state.droppedPackages.map(parcel => parcel.qty)).toEqual([6, 1, 2])
    expect(state.carrying).toMatchObject({ id: 'bread', qty: 6 })
    expect(state.carrying!.mesh.userData.cartonOpened).toBe(true)
    expect(state.droppedPackages[2].mesh.userData.cartonOpened).toBe(true)
    expect(context.fillText).toHaveBeenCalledWith('1 ITEMS / BOX', 128, 49)
    expect(context.fillText).toHaveBeenCalledWith('2 ITEMS / BOX', 128, 49)
    expect(state.deliveries.reduce((sum, parcel) => sum + parcel.qty, 0) + state.droppedPackages.reduce((sum, parcel) => sum + parcel.qty, 0) + state.carrying!.qty).toBe(28)
    expect(new Set([...state.deliveries, ...state.droppedPackages, state.carrying!].map(parcel => parcel.mesh)).size).toBe(8)
  })

  it('disposes each carton label texture when its carton is recycled', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    const state = game as unknown as { makeParcel: (product: typeof products[number]) => THREE.Group; disposeProductMesh: (mesh: THREE.Group) => void }
    const parcel = state.makeParcel(products.find(product => product.id === 'bread')!)
    const label = parcel.children.find(object => (object as THREE.Mesh).isMesh && (object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial && !!((object as THREE.Mesh).material as THREE.MeshStandardMaterial).map) as THREE.Mesh
    const labelTexture = (label.material as THREE.MeshStandardMaterial).map!
    const dispose = vi.spyOn(labelTexture, 'dispose')

    state.disposeProductMesh(parcel)

    expect(dispose).toHaveBeenCalledOnce()
  })

  it('stocks all six carton items across a shelf row boundary in one action', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    const state = game as unknown as { player: THREE.Vector3; interact: () => void; cash: number; fixtures: { id: string; displayedProducts: { id: string }[] }[]; carrying?: { id: string; qty: number } }
    const stock = products.find(product => product.id === 'bread')!
    const initialStock = stock.qty
    const shelf = state.fixtures.find(fixture => fixture.id === 'shelf')!
    const initialDisplayCount = shelf.displayedProducts.length
    state.player.set(-11, 0, -10.2)
    state.interact()
    state.cash = 1000
    game.orderDelivery('bread', 1)
    game.closeComputer()
    state.player.set(4.1, 0, 17.9)
    state.interact()
    state.player.set(0, 0, -2.3)
    state.interact()

    expect(stock.qty - initialStock).toBe(6)
    expect(shelf.displayedProducts.length - initialDisplayCount).toBe(6)
    expect(shelf.displayedProducts.slice(initialDisplayCount).filter(item => item.id === 'bread')).toHaveLength(6)
    expect(state.carrying).toMatchObject({ id: 'bread', qty: 0 })
    expect(game.getStats().carryingCartonOpen).toBe(true)
    expect(stock.qty - initialStock + state.carrying!.qty).toBe(6)
  })

  it('reflows shelf slots after a shopper takes a middle item so restocking does not overlap', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    const state = game as unknown as {
      mode: string; player: THREE.Vector3; fixtures: any[]; shoppers: any[]; carrying?: { id: string; qty: number; mesh: THREE.Group }
      addShelfProducts: (product: typeof products[number], amount: number, fixture: any) => void
      completeShoppingStop: (shopper: any) => void; placeCarriedProduct: () => void; refreshQueuePositions: () => void
    }
    state.mode = 'menu'
    vi.spyOn(state, 'refreshQueuePositions').mockImplementation(() => undefined)
    const shelf = state.fixtures.find(fixture => fixture.id === 'shelf')!
    const chips = products.find(product => product.id === 'potato-chips')!
    const bread = products.find(product => product.id === 'bread')!
    state.addShelfProducts(chips, 2, shelf)
    state.addShelfProducts(bread, 16, shelf)
    chips.qty = 2
    bread.qty = 16

    const shopper = {
      shoppingPlan: [{ id: bread.id, fixture: shelf }], shoppingIndex: 0,
      profile: { personality: 'random', returnChance: 0, browseSeconds: 1 },
      root: new THREE.Group(), items: [], basketProducts: [], basket: new THREE.Group(),
      arms: [{ rotation: new THREE.Euler() }], lane: -3.4, queueSlot: -1,
    }
    state.shoppers.push(shopper)
    state.completeShoppingStop(shopper)
    expect(shelf.displayedProducts).toHaveLength(17)
    expect(shelf.displayCount).toBe(17)
    expect(bread.qty).toBe(15)

    state.player.set(shelf.x, 0, shelf.z)
    state.carrying = { id: bread.id, qty: 1, mesh: new THREE.Group() }
    state.placeCarriedProduct()

    expect(state.carrying.qty).toBe(0)
    expect(shelf.displayCount).toBe(18)
    const positions = shelf.displayedProducts.map((item: { mesh: THREE.Group }) => item.mesh.position.toArray().map(value => value.toFixed(3)).join(','))
    expect(new Set(positions).size).toBe(18)
  })

  it('builds warm street lamps along both sides of the road', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    const lamps = game.scene.children.filter(object => object.userData.role === 'roadside-lamp')

    expect(lamps).toHaveLength(14)
    expect(lamps.filter(lamp => lamp.position.x < 0)).toHaveLength(7)
    expect(lamps.filter(lamp => lamp.position.x > 0)).toHaveLength(7)
    for (const lamp of lamps) expect(lamp.getObjectByName('roadside-lamp-light')).toBeInstanceOf(THREE.PointLight)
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
    const look = { x: 0, y: 0 }
    const input = { move, takeLook: () => ({ ...look }), consume: () => false, held: () => false } as unknown as Input
    const audio = { play: vi.fn() } as unknown as Audio
    const game = new Game(renderer, input, audio, () => undefined, vi.fn())
    const state = game as unknown as {
      shopOpen: boolean; spawn: number; shoppers: any[]; player: THREE.Vector3; yaw: number; avatarYaw: number
      spawnShopper: () => void; setShopperTarget: (shopper: any, x: number, z: number) => void; getFixtureApproachPoint: (fixture: any, from: THREE.Vector3) => THREE.Vector3 | undefined; interact: () => void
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
    expect(Math.abs(shopper.root.position.x)).toBeLessThanOrEqual(.75)
    expect(shopper.root.position.z).toBeCloseTo(15.2)
    let doorSegment = shopper.root.position.clone()
    for (const waypoint of shopper.path) { expect(state.segmentClear(doorSegment, waypoint)).toBe(true); if (waypoint.z > 13.25) expect(Math.abs(waypoint.x)).toBeLessThan(2.05); doorSegment = waypoint }
    shopper.root.position.set(-3.4, 0, 4)
    state.setShopperTarget(shopper, -3.4, 8.65)
    expect(state.segmentClear(shopper.root.position, shopper.target)).toBe(false)
    let previous = shopper.root.position.clone()
    for (const waypoint of shopper.path) {
      expect(state.segmentClear(previous, waypoint)).toBe(true)
      previous = waypoint
    }
    const plan = shopper.shoppingPlan as { id: string; fixture: { displayedProducts: { id: string; mesh: THREE.Group }[]; mesh: THREE.Group } }[]
    shopper.profile.returnChance = 0
    expect(plan.length).toBeGreaterThan(0)
    const firstStop = plan[0]
    const firstDisplay = firstStop.fixture.displayedProducts.find(item => item.id === firstStop.id)!
    expect(firstStop.fixture.mesh.children).toContain(firstDisplay.mesh)
    const firstProduct = products.find(product => product.id === firstStop.id)!
    const firstStock = firstProduct.qty

    // A timer alone is not enough: the shopper stays on the aisle trip and stock is unchanged.
    const approach = state.getFixtureApproachPoint(firstStop.fixture, shopper.root.position)!
    state.setShopperTarget(shopper, approach.x, approach.z)
    expect(shopper.target.distanceTo(new THREE.Vector3(firstStop.fixture.mesh.position.x, 0, firstStop.fixture.mesh.position.z))).toBeGreaterThan(.8)
    shopper.timer = 0.01
    game.step(0.02)
    expect(shopper.phase).toBe('shop')
    expect(shopper.items).toHaveLength(0)
    expect(firstProduct.qty).toBe(firstStock)

    // Simulate reaching each planned fixture; only that fixture's actual product mesh is picked up.
    for (const stop of plan) {
      const target = state.getFixtureApproachPoint(stop.fixture, shopper.root.position)!
      state.setShopperTarget(shopper, target.x, target.z)
      shopper.root.position.copy(shopper.target)
      shopper.path = [shopper.target.clone()]
      shopper.pathIndex = 0
      shopper.timer = 0.01
      const quantityBefore = products.find(product => product.id === stop.id)!.qty
      const meshBefore = stop.fixture.displayedProducts.find(item => item.id === stop.id)!.mesh
      game.step(0.02)
      expect(shopper.items).toContain(stop.id)
      expect(products.find(product => product.id === stop.id)!.qty).toBe(quantityBefore - 1)
      expect(stop.fixture.mesh.children).not.toContain(meshBefore)
      expect(shopper.basketProducts).toContain(meshBefore)
    }
    expect(shopper.phase).toBe('queue')
    expect(shopper.basketProducts).toHaveLength(plan.length)
    expect(shopper.basket.children.length).toBeGreaterThan(plan.length)

    state.player.set(shopper.lane, 0, 7.1)
    game.registerAction()
    expect(shopper.checkoutStage).toBe('scanning')
    expect(shopper.scanned).toBe(0)
    game.registerAction()
    expect(shopper.scannedProducts).toHaveLength(1)
    expect(game.scene.children).toContain(shopper.scannedProducts[0])
    while (shopper.scanned < shopper.items.length) game.registerAction()
    const total = shopper.items.reduce((sum: number, id: string) => sum + products.find(product => product.id === id)!.price, 0)
    shopper.paymentMethod = 'card'
    game.takeCustomerPayment()
    game.render(0, .5)
    expect(shopper.checkoutToken).toBeDefined()
    game.submitPayment(total)
    expect(shopper.phase).toBe('leave')
    expect(shopper.root.userData.hasShoppingBag).toBe(true)
    expect(shopper.target.x).toBe(0)
    expect(shopper.target.z).toBeCloseTo(15)
    expect(shopper.scannedProducts).toHaveLength(plan.length)
    expect(shopper.scannedProducts.every((mesh: THREE.Group) => mesh.parent === shopper.root)).toBe(true)
    expect(shopper.root.userData.shoppingBag).toBeDefined()

    // The avatar turns to the joystick's actual world-space travel vector, not the camera heading.
    state.player.set(0, 0, 9)
    state.yaw = 0
    state.avatarYaw = 0
    move.x = 1
    move.y = 0
    game.step(0.1)
    expect(state.avatarYaw).toBeGreaterThan(0.9)
    expect(state.avatarYaw).toBeLessThan(1.3)
    // Changing the camera while strafing does not override the movement heading.
    look.x = .25
    game.step(0.1)
    expect(state.yaw).toBeCloseTo(-.25)
    expect(state.avatarYaw).toBeGreaterThan(1.1)
    expect(state.avatarYaw).toBeLessThan(1.6)
    const headingWhenStopped = state.avatarYaw
    move.x = 0
    game.step(0.5)
    expect(state.avatarYaw).toBeCloseTo(headingWhenStopped, 5)
  })

  it('rents a visible cashier for exactly one hour and opens/closes automatic entrance doors for arriving shoppers', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    game.start()
    const state = game as unknown as {
      cash: number; cashierSeconds: number; staff: number; cashierMesh?: THREE.Group
      updateCashier: (dt: number) => void; updateShoppers: (dt: number) => void
      entranceDoors: THREE.Group[]; entranceDoorOpen: number
      shoppers: any[]; spawnShopper: () => void; updateEntranceDoors: (dt: number) => void
    }

    state.cash = 1000
    game.hire()
    const cashier = state.cashierMesh!
    expect(state.cashierSeconds).toBe(3600)
    expect(game.getStats().cashierSeconds).toBe(3600)
    expect(cashier.userData.role).toBe('cashier')
    expect(game.scene.children).toContain(cashier)
    expect(state.cash).toBe(400)
    game.hire()
    expect(state.cash).toBe(400)
    expect(state.cashierSeconds).toBe(3600)

    state.spawnShopper()
    const customer = state.shoppers[0]
    const stop = customer.shoppingPlan[0]
    const displayIndex = stop.fixture.displayedProducts.findIndex((item: { id: string }) => item.id === stop.id)
    const [display] = stop.fixture.displayedProducts.splice(displayIndex, 1)
    stop.fixture.mesh.remove(display.mesh)
    customer.basket.add(display.mesh)
    customer.basketProducts.push(display.mesh)
    customer.items.push(stop.id)
    products.find(product => product.id === stop.id)!.qty--
    customer.phase = 'queue'
    customer.target.copy(customer.root.position)
    customer.path = [customer.target.clone()]
    customer.timer = .01
    const sale = products.find(product => product.id === stop.id)!.price
    const cashBeforeSale = state.cash
    state.updateShoppers(.02)
    expect(game.getStats().served).toBe(1)
    expect(state.cash).toBe(cashBeforeSale + sale)
    expect(game.getStats().revenue).toBe(sale)

    state.updateCashier(3599)
    expect(game.getStats().cashierSeconds).toBe(1)
    expect(game.scene.children).toContain(cashier)
    state.updateCashier(1)
    expect(game.getStats().cashierSeconds).toBe(0)
    expect(state.staff).toBe(0)
    expect(game.scene.children).not.toContain(cashier)

    state.spawnShopper()
    expect(state.shoppers.length).toBeGreaterThan(0)
    const closedLeft = state.entranceDoors[0].position.x
    const closedRight = state.entranceDoors[1].position.x
    state.updateEntranceDoors(.3)
    expect(state.entranceDoorOpen).toBeGreaterThan(.8)
    expect(state.entranceDoors[0].position.x).toBeLessThan(closedLeft)
    expect(state.entranceDoors[1].position.x).toBeGreaterThan(closedRight)
    state.shoppers.length = 0
    state.updateEntranceDoors(1)
    expect(state.entranceDoorOpen).toBeLessThan(.01)
    expect(state.entranceDoors[0].position.x).toBeCloseTo(closedLeft)
    expect(state.entranceDoors[1].position.x).toBeCloseTo(closedRight)
  })
})


describe('game autosave, product prices, and avatar direction', () => {
  it('suppresses 98% of very-high-price demand, exempts shortage items, and toggles both camera views', () => {
    expect(shouldSuppressVeryHighDemand(.979, false)).toBe(true)
    expect(shouldSuppressVeryHighDemand(.98, false)).toBe(false)
    expect(shouldSuppressVeryHighDemand(0, true)).toBe(false)

    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    game.start()
    expect(game.getStats().camera).toBe('third')
    game.setCamera()
    expect(game.getStats().camera).toBe('first')
    game.setCamera()
    expect(game.getStats().camera).toBe('third')
  })

  it('restores local game progress and applies the selected retail tier', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const mem = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => mem.get(key) ?? null, setItem: (key: string, value: string) => { mem.set(key,value) } } })
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: {x:0,y:0}, takeLook: () => ({x:0,y:0}), consume: () => false, held: () => false } as unknown as Input
    const audio = { play: vi.fn() } as unknown as Audio
    const game = new Game(renderer,input,audio,()=>undefined,vi.fn())
    game.start()
    const internal = game as unknown as {cash:number;player:THREE.Vector3;persistGameState:()=>void;computerOpen:boolean}
    internal.cash=987;internal.player.set(2,0,4);internal.computerOpen=true
    game.setPriceTier('rice','very-high')
    const highPrice=products.find(p=>p.id==='rice')!.price
    internal.persistGameState()
    const restored = new Game(renderer,input,audio,()=>undefined,vi.fn())
    expect(restored.getStats().cash).toBe(987)
    expect(restored.getStats().stock.find(p=>p.id==='rice')?.price).toBe(highPrice)
    expect(restored.getStats().stock.find(p=>p.id==='rice')?.tier).toBe('very-high')
    expect((restored as unknown as {player:THREE.Vector3}).player.x).toBe(2)
    expect((restored as unknown as {player:THREE.Vector3}).player.z).toBe(4)
    products.find(p=>p.id==='rice')!.price=60
  })

  it('uses a fixed quarter-turn to align the model front with the movement heading and keeps facing when stopped', () => {
    expect(AVATAR_MODEL_FORWARD_YAW).toBeCloseTo(-Math.PI/2)
    expect(headingFromVelocity(0,-1,0)).toBeCloseTo(Math.PI)
    expect(headingFromVelocity(1,0,0)).toBeCloseTo(Math.PI/2)
    expect(headingFromVelocity(-1,0,0)).toBeCloseTo(-Math.PI/2)
    expect(headingFromVelocity(0,0,1)).toBe(1)
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const move = {x:0,y:1}
    const input = {move,takeLook:()=>({x:0,y:0}),consume:()=>false,held:()=>false} as unknown as Input
    const game = new Game(renderer,input,{play:vi.fn()} as unknown as Audio,()=>undefined,vi.fn())
    game.start()
    const internal = game as unknown as {avatarYaw:number}
    game.step(.2)
    expect(Math.abs(Math.abs(internal.avatarYaw)-Math.PI)).toBeLessThan(.3)
    move.y=0;move.x=1;game.step(.2)
    const side = internal.avatarYaw
    expect(side).toBeGreaterThan(1)
    move.x=0;game.step(.5)
    expect(internal.avatarYaw).toBeCloseTo(side,4)
    move.x=0;game.step(.5)
    expect(internal.avatarYaw).toBeCloseTo(side,4)
  })
})

describe('family shoppers and working refrigerator', () => {
  it('creates a close-following child with a family profile and opens and closes the glass fridge doors', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    const state = game as unknown as {
      player: THREE.Vector3; fixtures: { id: string; mesh: THREE.Group }[]
      addPlacedFixture: (id: string, x: number, z: number, yaw: number) => unknown
      makeShopper: (profile: ReturnType<typeof createShopperProfile>) => { root: THREE.Group; child?: THREE.Group }
    }
    const familyProfile = createShopperProfile(() => .56)
    expect(familyProfile.personality).toBe('family')
    expect(familyProfile.hasChild).toBe(true)
    const family = state.makeShopper(familyProfile)
    expect(family.child).toBeDefined()
    expect(family.child!.parent).toBe(family.root)
    expect(family.child!.position.x).toBeCloseTo(-.48)
    expect(createShopperProfile(() => .44).ageGroup).toBe('teen')

    state.addPlacedFixture('fridge', 4, -2, 0)
    state.player.set(4, 0, -2)
    expect(game.getStats().fridgeNearby).toBe(true)
    const fridge = state.fixtures.find(fixture => fixture.id === 'fridge')!
    const doors = fridge.mesh.children.filter(child => child.name.includes('fridge-') && child.name.endsWith('-door'))
    expect(doors).toHaveLength(1)
    expect((doors[0].getObjectByName('fridge-glass-door-pane') as THREE.Mesh).material).toMatchObject({ transparent: true })
    expect(fridge.mesh.getObjectByName('fridge-temperature-display')).toBeDefined()
    expect(fridge.mesh.getObjectByName('fridge-interior-light')).toBeDefined()

    game.toggleFridge()
    expect(game.getStats().fridgeOpen).toBe(true)
    game.render(0, .2)
    const openAngle = Math.abs(doors[0].rotation.y)
    expect(openAngle).toBeGreaterThan(.5)
    game.toggleFridge()
    game.render(0, .2)
    expect(game.getStats().fridgeOpen).toBe(false)
    expect(Math.abs(doors[0].rotation.y)).toBeLessThan(openAngle)
  })

  it('returns basket stock when an impatient shopper abandons a long checkout queue', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, vi.fn())
    game.start()
    const state = game as unknown as { shoppers: any[]; spawnShopper: () => void; updateShoppers: (dt: number) => void; activeCustomer: any; scan: (shopper: any) => void }
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.profile.personality = 'impatient'
    shopper.profile.queueLimit = 2
    const stop = shopper.shoppingPlan[0]
    const secondDisplayIndex = stop.fixture.displayedProducts.findIndex((item: { id: string }) => item.id !== stop.id)
    expect(secondDisplayIndex).toBeGreaterThanOrEqual(0)
    const secondStop = { id: stop.fixture.displayedProducts[secondDisplayIndex].id, fixture: stop.fixture }
    const product = products.find(item => item.id === stop.id)!
    const secondProduct = products.find(item => item.id === secondStop.id)!
    const before = product.qty
    const secondBefore = secondProduct.qty
    const index = stop.fixture.displayedProducts.findIndex((item: { id: string }) => item.id === stop.id)
    const [display] = stop.fixture.displayedProducts.splice(index, 1)
    const [secondDisplay] = stop.fixture.displayedProducts.splice(secondDisplayIndex > index ? secondDisplayIndex - 1 : secondDisplayIndex, 1)
    stop.fixture.mesh.remove(display.mesh)
    stop.fixture.mesh.remove(secondDisplay.mesh)
    stop.fixture.displayCount = stop.fixture.displayedProducts.length
    product.qty--
    secondProduct.qty--
    shopper.basket.add(display.mesh)
    shopper.basket.add(secondDisplay.mesh)
    shopper.basketProducts.push(display.mesh)
    shopper.basketProducts.push(secondDisplay.mesh)
    shopper.items.push(stop.id)
    shopper.items.push(secondStop.id)
    shopper.shoppingPlan = [stop, secondStop]
    shopper.shoppingIndex = shopper.shoppingPlan.length
    shopper.phase = 'queue'
    shopper.queueTimer = 13.9
    shopper.checkoutStage = undefined
    shopper.target.copy(shopper.root.position)
    shopper.path = [shopper.target.clone()]
    shopper.pathIndex = 0
    state.activeCustomer = shopper

    state.updateShoppers(.2)
    expect(shopper.phase).toBe('leave')
    expect(shopper.items).toHaveLength(0)
    expect(product.qty).toBe(before)
    expect(secondProduct.qty).toBe(secondBefore)
    expect(stop.fixture.displayedProducts.some((item: { id: string }) => item.id === stop.id)).toBe(true)
    expect(stop.fixture.displayedProducts.some((item: { id: string }) => item.id === secondStop.id)).toBe(true)
    expect(state.activeCustomer).toBeNull()
  })

  it('finds a stocked alternative when a planned product shelf is empty', () => {
    const context = { fillStyle: '', font: '', textAlign: '', fillRect: vi.fn(), fillText: vi.fn() }
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) } })
    vi.spyOn(GLTFLoader.prototype, 'load').mockImplementation(() => undefined as never)
    const renderer = { shadowMapSize: 512, render: vi.fn() } as unknown as Renderer
    const input = { move: { x: 0, y: 0 }, takeLook: () => ({ x: 0, y: 0 }), consume: () => false, held: () => false } as unknown as Input
    const toast = vi.fn()
    const game = new Game(renderer, input, { play: vi.fn() } as unknown as Audio, () => undefined, toast)
    game.start()
    const state = game as unknown as { shoppers: any[]; spawnShopper: () => void; completeShoppingStop: (shopper: any) => void }
    state.spawnShopper()
    const shopper = state.shoppers[0]
    const missing = shopper.shoppingPlan[0]
    const missingProduct = products.find(item => item.id === missing.id)!
    missingProduct.qty = 0
    shopper.profile.returnChance = 0
    shopper.shoppingPlan = [missing]

    state.completeShoppingStop(shopper)
    expect(shopper.shoppingPlan[0].id).not.toBe(missing.id)
    expect(shopper.shoppingPlan[0].fixture.displayedProducts.some((item: { id: string }) => item.id === shopper.shoppingPlan[0].id)).toBe(true)
    expect(shopper.shoppingIndex).toBe(0)
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('shelf was empty'))
  })
})
