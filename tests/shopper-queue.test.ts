import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Game, products } from '../src/game/game'
import type { Audio } from '../src/engine/audio'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'

type TestGameState = {
  shoppers: any[]
  cashierSeconds: number
  staff: number
  activeCustomer: any
  shopOpen: boolean
  computerOpen: boolean
  served: number
  basePrices: Map<string, number>
  priceTiers: Map<string, string>
  addPlacedFixture: (id: string, x: number, z: number, yaw: number) => any
  addShelfProducts: (product: any, amount: number, fixture: any) => void
  setShopperTarget: (shopper: any, x: number, z: number) => void
  spawnShopper: () => void
  refreshQueuePositions: () => void
  updateShoppers: (dt: number) => void
  scan: (shopper: any) => void
  sendShopperToExit: (shopper: any) => void
  shopperWithinReach: (position: THREE.Vector3, target: THREE.Vector3) => boolean
  getFixtureApproachPoint: (fixture: any, from: THREE.Vector3, requester?: any) => THREE.Vector3 | undefined
  shopperRouteReaches: (route: THREE.Vector3[], start: THREE.Vector3, target: THREE.Vector3) => boolean
  findShopperPath: (start: THREE.Vector3, target: THREE.Vector3) => THREE.Vector3[]
  findShopperRouteVia: (start: THREE.Vector3, via: THREE.Vector3, goal: THREE.Vector3) => THREE.Vector3[] | undefined
  chooseShopperVelocity: (...args: any[]) => THREE.Vector3
  repathAroundFixture: (shopper: any) => boolean
  recoverShopperPath: (shopper: any) => boolean
  stockReservations: Map<string, number>
}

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

function withTestInventory(minimumQuantity: number, run: () => void): void {
  const originalQuantities = products.map(product => product.qty)
  products.forEach(product => { product.qty = Math.max(product.qty, minimumQuantity) })
  try {
    run()
  } finally {
    products.forEach((product, index) => { product.qty = originalQuantities[index] })
  }
}

describe('shopper queue geometry and navigation', () => {
  it('assigns unique reachable slots for a seven-shopper crowd', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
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

    const stranded = state.shoppers[0]
    stranded.path = []
    stranded.pathIndex = 0
    stranded.repathCooldown = 0
    state.updateShoppers(0.1)
    expect(stranded.path.length).toBeGreaterThan(0)

    stranded.recoveryFailures = 2
    state.updateShoppers(0.1)
    expect(stranded.phase).toBe('queue')

    const beforeRescue = stranded.root.position.clone()
    stranded.recoveryFailures = 4
    stranded.path = []
    state.updateShoppers(0.1)
    expect(stranded.phase).toBe('leave')
    expect(stranded.root.position.toArray()).toEqual(beforeRescue.toArray())
    expect(stranded.target.z).toBe(15)
    expect(stranded.blockedTimer).toBe(0)
    expect(stranded.progressTimer).toBe(0)

    const scanned = new THREE.Group()
    const basketItem = new THREE.Group()
    game.scene.add(scanned)
    stranded.basket.add(basketItem)
    stranded.scannedProducts.push(scanned)
    stranded.basketProducts.push(basketItem)
    stranded.recoveryFailures = 4
    stranded.path = []
    state.updateShoppers(0.1)
    expect(state.shoppers).not.toContain(stranded)
    expect(stranded.root.parent).toBeNull()
    expect(scanned.parent).toBeNull()
    expect(basketItem.parent).toBeNull()
  })

  it('finishes a stalled shopping trip normally when the shopper already picked up products', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.profile.personality = 'regular'
    shopper.items = ['rice']
    const basketItem = new THREE.Group()
    shopper.basket.add(basketItem)
    shopper.basketProducts.push(basketItem)
    const start = shopper.root.position.clone()
    shopper.recoveryFailures = 4

    state.updateShoppers(0.1)

    expect(shopper.phase).toBe('queue')
    expect(shopper.basketProducts).toContain(basketItem)
    expect(shopper.root.position.toArray()).toEqual(start.toArray())
    expect(shopper.recoveryFailures).toBe(0)
  })

  it('joins a recovery route at the real endpoint instead of leaving a gap at its detour', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    const start = new THREE.Vector3(0, 0, 0)
    const detour = new THREE.Vector3(5, 0, 0)
    const firstLegEnd = detour.clone().add(new THREE.Vector3(0.5, 0, 0))
    const goal = new THREE.Vector3(10, 0, 0)
    const pathStarts: THREE.Vector3[] = []
    state.findShopperPath = (from, target) => {
      pathStarts.push(from.clone())
      return [target.distanceTo(detour) < 0.001 ? firstLegEnd.clone() : goal.clone()]
    }
    state.shopperRouteReaches = () => true

    const route = state.findShopperRouteVia(start, detour, goal)

    expect(pathStarts).toHaveLength(2)
    expect(pathStarts[1].toArray()).toEqual(firstLegEnd.toArray())
    expect(route?.map(point => point.toArray())).toEqual([firstLegEnd.toArray(), goal.toArray()])
  })

  it('removes a leaving shopper who is inside the exit zone even if their path index is stale', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.phase = 'leave'
    shopper.root.position.set(0.1, 0, 14.65)
    shopper.target.set(0, 0, 15)
    shopper.path = [new THREE.Vector3(0, 0, 10), new THREE.Vector3(0.5, 0, 14.8), shopper.target.clone()]
    shopper.pathIndex = 1
    state.chooseShopperVelocity = () => new THREE.Vector3()

    state.updateShoppers(0.05)

    expect(shopper.pathIndex).toBe(1)
    expect(state.shoppers).not.toContain(shopper)
    expect(shopper.root.parent).toBeNull()
  })

  it('walks from shopping through player checkout and leaves without teleporting', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.profile.personality = 'regular'
    shopper.profile.returnChance = 0
    expect(shopper.shoppingPlan.length).toBeGreaterThan(0)

    for (let frame = 0; frame < 2400 && shopper.phase === 'shop'; frame++) state.updateShoppers(0.05)
    expect(shopper.phase).toBe('queue')
    expect(shopper.items.length).toBeGreaterThan(0)
    expect(shopper.scanned).toBe(0)

    const player = (game as unknown as { player: THREE.Vector3 }).player
    player.set(shopper.lane, 0, 7.1)
    game.registerAction()
    expect(shopper.checkoutStage).toBe('scanning')
    expect(shopper.scanned).toBe(0)
    while (shopper.scanned < shopper.items.length) game.registerAction()
    expect(shopper.checkoutStage).toBe('payment')
    const checkoutPosition = shopper.root.position.clone()
    shopper.paymentMethod = 'card'
    game.takeCustomerPayment()
    expect(shopper.checkoutStage).toBe('card-reader')
    game.render(0, .5)
    expect(shopper.checkoutToken).toBeDefined()
    game.submitPayment(shopper.paymentTotal)
    expect(shopper.phase).toBe('leave')
    expect(shopper.root.position.toArray()).toEqual(checkoutPosition.toArray())
    expect(shopper.root.userData.shoppingBag).toBeDefined()
    expect(shopper.scannedProducts.every((item: THREE.Group) => item.parent === shopper.root)).toBe(true)

    let walkedTowardExit = false
    for (let frame = 0; frame < 2400 && state.shoppers.includes(shopper); frame++) {
      state.updateShoppers(0.05)
      if (shopper.root.position.distanceTo(checkoutPosition) > 0.2) walkedTowardExit = true
    }
    expect(walkedTowardExit).toBe(true)
    expect(state.shoppers).not.toContain(shopper)
    expect(shopper.root.parent).toBeNull()
  })

  it('accepts cash, builds exact change from denominations, then completes the sale', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.phase = 'queue'
    shopper.items = [products[0].id]
    shopper.scanned = 0
    state.activeCustomer = shopper
    while (shopper.scanned < shopper.items.length) state.scan(shopper)

    const total = shopper.paymentTotal as number
    const beforeCash = game.getStats().cash
    shopper.paymentMethod = 'cash'
    shopper.cashTendered = Math.ceil((total + .01) / 50) * 50
    game.takeCustomerPayment()
    expect(shopper.checkoutStage).toBe('change')
    game.render(0, .5)
    expect(shopper.paymentProp).toBeUndefined()
    const due = shopper.cashTendered - total
    expect(due).toBeGreaterThan(0)

    game.addChangeDenomination(500)
    expect(shopper.changeGiven).toBe(0)
    game.addChangeDenomination(1)
    const tentativeCoin = shopper.changeProps?.at(-1)
    expect(tentativeCoin?.parent).toBeDefined()
    game.undoChangeDenomination()
    expect(tentativeCoin?.parent).toBeNull()
    game.submitPayment(undefined)
    expect(shopper.phase).toBe('queue')

    let remaining = due
    for (const denomination of [500, 200, 100, 50, 20, 10, 5, 2, 1]) {
      while (remaining >= denomination) {
        game.addChangeDenomination(denomination)
        remaining -= denomination
      }
    }
    expect(shopper.changeGiven).toBe(due)
    game.submitPayment(undefined)
    expect(shopper.phase).toBe('leave')
    expect(shopper.changeProps?.every((token: THREE.Group) => token.parent === shopper.root)).toBe(true)
    expect(game.getStats().cash).toBeCloseTo(beforeCash + total)
    expect(game.getStats().revenue).toBeCloseTo(total)
  })

  it('takes a card, requires the exact total on the POS keypad, and settles the card sale', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.phase = 'queue'
    shopper.items = [products[0].id]
    shopper.scanned = 0
    state.activeCustomer = shopper
    while (shopper.scanned < shopper.items.length) state.scan(shopper)

    shopper.paymentMethod = 'card'
    game.takeCustomerPayment()
    expect(shopper.checkoutStage).toBe('card-reader')
    const total = shopper.paymentTotal as number
    game.setCardEntry((total + 1).toFixed(2))
    expect(game.getStats().checkout?.cardEntry).toBe((total + 1).toFixed(2))
    game.submitPayment(total + 1)
    expect(shopper.phase).toBe('queue')
    game.setCardEntry(total.toFixed(2))
    game.submitPayment(total)
    expect(shopper.phase).toBe('leave')
    expect(game.getStats().revenue).toBeCloseTo(total)
  })

  it('moves a crowd through the entrance without long navigation pauses', () => {
    withTestInventory(40, () => {
      const game = createGame()
      const state = game as unknown as TestGameState
      for (let index = 0; index < 12; index++) {
        state.spawnShopper()
        state.stockReservations.clear()
        const shopper = state.shoppers.at(-1)
        shopper.profile.personality = 'regular'
        shopper.profile.returnChance = 0
        shopper.profile.browseSeconds = 1.8
      }
      state.shopOpen = false
      const crowd = [...state.shoppers]
      const crossingTimes = new Map(crowd.map(shopper => [shopper, null as number | null]))
      const pauses = new Map(crowd.map(shopper => [shopper, { current: 0, max: 0 }]))

      for (let frame = 1; frame <= 80 && crowd.some(shopper => crossingTimes.get(shopper) === null); frame++) {
        game.step(0.05)
        for (const shopper of crowd) {
          const debug = game.debugShoppers().find(item => item.aiOrder === shopper.aiOrder)
          if (!debug) continue
          if (crossingTimes.get(shopper) === null && shopper.root.position.z < 13.25) crossingTimes.set(shopper, frame * 0.05)
          const pause = pauses.get(shopper)!
          if (!debug.withinReach && debug.speed < 0.05) {
            pause.current += 0.05
            pause.max = Math.max(pause.max, pause.current)
          } else pause.current = 0
        }
      }

      for (const shopper of crowd) {
        expect(crossingTimes.get(shopper), `shopper ${shopper.aiOrder} should leave the entrance`).not.toBeNull()
        expect(crossingTimes.get(shopper)!).toBeLessThanOrEqual(3)
        expect(pauses.get(shopper)!.max).toBeLessThanOrEqual(1)
      }
    })
  })

  it('completes full trips with default shopper profiles and no long off-target freezes', () => {
    withTestInventory(100, () => {
      const game = createGame()
      const state = game as unknown as TestGameState
      for (let index = 0; index < 10; index++) state.spawnShopper()
      state.shopOpen = false
      const crowd = [...state.shoppers]
      const crossingTimes = new Map(crowd.map(shopper => [shopper, null as number | null]))
      const pauses = new Map(crowd.map(shopper => [shopper, { current: 0, max: 0, snapshot: '' }]))
      const browsePauses = new Map(crowd.map(shopper => [shopper, { current: 0, max: 0, shoppingIndex: -1, snapshot: '' }]))

      for (let frame = 1; frame <= 12000 && crowd.some(shopper => state.shoppers.includes(shopper)); frame++) {
        game.step(0.05)
        const diagnostics = new Map(game.debugShoppers().map(item => [item.aiOrder, item]))
        for (const shopper of crowd) {
          const debug = diagnostics.get(shopper.aiOrder)
          if (!debug) continue
          if (crossingTimes.get(shopper) === null && shopper.root.position.z < 13.25) crossingTimes.set(shopper, frame * 0.05)
          const pause = pauses.get(shopper)!
          if (!debug.withinReach && debug.speed < 0.05) {
            pause.current++
            if (pause.current > pause.max) {
              pause.max = pause.current
              const waypoint = shopper.path[shopper.pathIndex]
              pause.snapshot = JSON.stringify({ phase:debug.phase, position:[debug.x,debug.z], target:debug.target, targetDistance:debug.targetDistance, pathLength:debug.pathLength, pathIndex:debug.pathIndex, waypoint:waypoint?.toArray(), waypointDistance:waypoint?.distanceTo(shopper.root.position), blockedTimer:debug.blockedTimer, progressTimer:debug.progressTimer, recoveryFailures:debug.recoveryFailures, repathCooldown:debug.repathCooldown, personality:shopper.profile.personality })
            }
          } else pause.current = 0
          const browsePause = browsePauses.get(shopper)!
          if (browsePause.shoppingIndex !== debug.shoppingIndex) {
            browsePause.shoppingIndex = debug.shoppingIndex
            browsePause.current = 0
          }
          if (debug.phase === 'shop' && debug.withinReach && debug.speed < 0.05) {
            browsePause.current++
            if (browsePause.current > browsePause.max) {
              browsePause.max = browsePause.current
              browsePause.snapshot = JSON.stringify({ personality:shopper.profile.personality, browseSeconds:shopper.profile.browseSeconds, shoppingIndex:debug.shoppingIndex, browseTimer:debug.browseTimer, position:[debug.x,debug.z], target:debug.target, targetDistance:debug.targetDistance })
            }
          } else browsePause.current = 0
        }
      }

      for (const shopper of crowd) {
        expect(crossingTimes.get(shopper), `shopper ${shopper.aiOrder} should cross the entrance`).not.toBeNull()
        expect(crossingTimes.get(shopper)!).toBeLessThanOrEqual(3.5)
        expect(pauses.get(shopper)!.max, `shopper ${shopper.aiOrder} had a navigation freeze: ${pauses.get(shopper)!.snapshot}`).toBeLessThanOrEqual(20)
        expect(browsePauses.get(shopper)!.max, `shopper ${shopper.aiOrder} lingered at a display: ${browsePauses.get(shopper)!.snapshot}`).toBeLessThanOrEqual(20)
        expect(state.shoppers).not.toContain(shopper)
        expect(shopper.root.parent).toBeNull()
      }
    })
  })

  it('picks a stocked fridge item, reaches checkout, and exits on the real game loop', () => {
    const originalQuantities = products.map(product => product.qty)
    products.forEach(product => { product.qty = 0 })
    const product = products.find(item => item.category === 'Drinks')!
    product.qty = 20

    try {
      const game = createGame()
      const state = game as unknown as TestGameState
      const fridge = state.addPlacedFixture('fridge', 4, -2, 0)
      state.addShelfProducts(product, 1, fridge)
      state.spawnShopper()
      state.shopOpen = false
      const shopper = state.shoppers[0]
      shopper.root.position.set(-0.46, 0, 15.2)
      shopper.profile.walkSpeed = 1.3
      shopper.profile.returnChance = 0
      const approach = state.getFixtureApproachPoint(fridge, shopper.root.position)!
      state.setShopperTarget(shopper, approach.x, approach.z)
      expect(shopper.shoppingPlan).toEqual([{ id: product.id, fixture: fridge }])

      const phases = new Set([shopper.phase])
      let itemPickupTime = Infinity
      let checkoutTime = Infinity
      let lastDebug: ReturnType<Game['debugShoppers']>[number] | undefined
      const trace: unknown[] = []
      for (let frame = 1; frame <= 1200 && state.shoppers.includes(shopper); frame++) {
        game.step(0.05)
        phases.add(shopper.phase)
        lastDebug = game.debugShoppers().find(item => item.aiOrder === shopper.aiOrder) ?? lastDebug
        if (frame % 20 === 0 && trace.length < 30) trace.push({
          time: frame * 0.05,
          phase: shopper.phase,
          position: [shopper.root.position.x, shopper.root.position.z],
          target: [shopper.target.x, shopper.target.z],
          waypoint: shopper.path[shopper.pathIndex]?.toArray(),
          pathIndex: shopper.pathIndex,
          timer: shopper.timer,
          shoppingIndex: shopper.shoppingIndex,
          items: [...shopper.items],
          diagnostic: lastDebug,
        })
        if (itemPickupTime === Infinity && shopper.items.includes(product.id)) itemPickupTime = frame * 0.05
        if (checkoutTime === Infinity && shopper.phase === 'queue') checkoutTime = frame * 0.05
      }

      const failureDetails = JSON.stringify({ profile: shopper.profile, phases: [...phases], lastDebug, trace })
      expect(itemPickupTime, `shopper should pick the fridge item promptly: ${failureDetails}`).toBeLessThan(25)
      expect(checkoutTime, 'shopper should reach checkout after shopping').toBeLessThan(30)
      expect(phases).toContain('queue')
      expect(phases).toContain('leave')
      expect(shopper.items).toContain(product.id)
      expect(state.shoppers).not.toContain(shopper)
      expect(shopper.root.parent).toBeNull()
    } finally {
      products.forEach((item, index) => { item.qty = originalQuantities[index] })
    }
  })

  it('lets budget and careful shoppers buy a product priced in the Profit tier', () => {
    const originalQuantities = products.map(product => product.qty)
    const product = products.find(item => item.id === 'rice')!
    const originalPrice = product.price
    products.forEach(item => { item.qty = 0 })
    product.qty = 20

    try {
      for (const personality of ['budget', 'careful'] as const) {
        const game = createGame()
        const state = game as unknown as TestGameState
        state.spawnShopper()
        state.shopOpen = false
        const shopper = state.shoppers[0]
        shopper.profile.personality = personality
        shopper.profile.returnChance = 0
        expect(shopper.shoppingPlan.map((stop: { id: string }) => stop.id)).toEqual([product.id])

        const basePrice = state.basePrices.get(product.id)!
        state.computerOpen = true
        game.setPriceTier(product.id, 'profit')
        state.computerOpen = false
        expect(state.priceTiers.get(product.id)).toBe('profit')
        expect(product.price).toBe(Math.round(basePrice * 1.3))

        const phases = new Set([shopper.phase])
        for (let frame = 0; frame < 1600 && state.shoppers.includes(shopper); frame++) {
          game.step(0.05)
          phases.add(shopper.phase)
        }

        expect(shopper.items, `${personality} shopper should buy at the Profit price`).toContain(product.id)
        expect(phases).toContain('queue')
        expect(phases).toContain('leave')
        expect(state.shoppers).not.toContain(shopper)
      }
    } finally {
      products.forEach((item, index) => { item.qty = originalQuantities[index] })
      product.price = originalPrice
    }
  })

  it('lets a shopper without a hired cashier self-check out and leave in the real game loop', () => {
    withTestInventory(40, () => {
      const game = createGame()
      const state = game as unknown as TestGameState
      state.spawnShopper()
      state.shopOpen = false
      const shopper = state.shoppers[0]
      shopper.profile.personality = 'regular'
      shopper.profile.returnChance = 0
      shopper.profile.browseSeconds = 1.8
      shopper.timer = 1.8
      const phases = new Set([shopper.phase])
      let displayPause = 0
      let longestDisplayPause = 0
      let navigationPause = 0
      let longestNavigationPause = 0

      for (let frame = 0; frame < 2400 && state.shoppers.includes(shopper); frame++) {
        game.step(0.05)
        phases.add(shopper.phase)
        const debug = game.debugShoppers().find(item => item.aiOrder === shopper.aiOrder)
        if (shopper.phase === 'shop' && debug?.withinReach && debug.speed < 0.05) {
          displayPause += 0.05
          longestDisplayPause = Math.max(longestDisplayPause, displayPause)
        } else displayPause = 0
        if (debug && !debug.withinReach && debug.speed < 0.05) {
          navigationPause += 0.05
          longestNavigationPause = Math.max(longestNavigationPause, navigationPause)
        } else navigationPause = 0
      }

      expect(phases.has('shop')).toBe(true)
      expect(phases.has('queue')).toBe(true)
      expect(phases.has('leave')).toBe(true)
      expect(shopper.items.length).toBeGreaterThan(0)
      expect(longestDisplayPause).toBeLessThanOrEqual(0.9)
      expect(longestNavigationPause).toBeLessThanOrEqual(1)
      expect(shopper.scanned).toBe(shopper.items.length)
      expect(state.cashierSeconds).toBe(0)
      expect(state.served).toBe(1)
      expect(state.shoppers).not.toContain(shopper)
      expect(shopper.root.parent).toBeNull()
    })
  })

  it('preserves player checkout when the shopper is served before the self-checkout timer expires', () => {
    withTestInventory(40, () => {
      const game = createGame()
      const state = game as unknown as TestGameState
      state.spawnShopper()
      state.shopOpen = false
      const shopper = state.shoppers[0]
      shopper.profile.personality = 'regular'
      shopper.profile.returnChance = 0

      for (let frame = 0; frame < 2400 && !(shopper.phase === 'queue' && state.shopperWithinReach(shopper.root.position, shopper.target)); frame++) game.step(0.05)
      expect(shopper.phase).toBe('queue')
      expect(state.shopperWithinReach(shopper.root.position, shopper.target)).toBe(true)
      for (let frame = 0; frame < 10; frame++) game.step(0.05)
      while (shopper.scanned < shopper.items.length) state.scan(shopper)
      expect(shopper.checkoutStage).toBe('payment')

      shopper.paymentMethod = 'card'
      game.takeCustomerPayment()
      game.submitPayment(shopper.paymentTotal)

      expect(shopper.phase).toBe('leave')
      expect(state.served).toBe(1)
    })
  })

  it('lets an active cashier serve a shopper and complete the exit walk', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.cashierSeconds = 3600
    state.staff = 1
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.profile.personality = 'regular'
    shopper.profile.returnChance = 0
    const phases = new Set([shopper.phase])

    for (let frame = 0; frame < 3200 && state.shoppers.includes(shopper); frame++) {
      state.updateShoppers(0.05)
      phases.add(shopper.phase)
    }

    expect(phases.has('queue')).toBe(true)
    expect(phases.has('leave')).toBe(true)
    expect(shopper.scanned).toBe(shopper.items.length)
    expect(state.served).toBe(1)
    expect(state.shoppers).not.toContain(shopper)
    expect(shopper.root.parent).toBeNull()
  })

  it('keeps a crowd moving through shopping and cashier checkout instead of stranding customers', () => {
    withTestInventory(40, () => {
      const game = createGame()
      const state = game as unknown as TestGameState
      state.cashierSeconds = 3600
      state.staff = 1
      for (let index = 0; index < 7; index++) state.spawnShopper()
      const crowd = [...state.shoppers]
      expect(crowd).toHaveLength(7)
      crowd.forEach(shopper => {
        shopper.profile.personality = 'regular'
        shopper.profile.returnChance = 0
      })
      const observedPhases = new Map(crowd.map(shopper => [shopper, new Set([shopper.phase])]))
      const initialServed = state.served

      for (let frame = 0; frame < 7200 && crowd.some(shopper => state.shoppers.includes(shopper)); frame++) {
        state.updateShoppers(0.05)
        for (const shopper of crowd) observedPhases.get(shopper)!.add(shopper.phase)
      }

      expect(state.served - initialServed).toBe(crowd.length)
      for (const shopper of crowd) {
        expect(observedPhases.get(shopper)?.has('shop')).toBe(true)
        expect(observedPhases.get(shopper)?.has('queue')).toBe(true)
        expect(observedPhases.get(shopper)?.has('leave')).toBe(true)
        expect(shopper.scanned).toBe(shopper.items.length)
        expect(state.shoppers).not.toContain(shopper)
        expect(shopper.root.parent).toBeNull()
      }
    })
  })

  it('moves a seven-shopper crowd through unattended checkout and out of the store in the real game loop', () => {
    withTestInventory(40, () => {
      const game = createGame()
      const state = game as unknown as TestGameState
      for (let index = 0; index < 7; index++) state.spawnShopper()
      state.shopOpen = false
      const crowd = [...state.shoppers]
      expect(crowd).toHaveLength(7)
      crowd.forEach(shopper => {
        shopper.profile.personality = 'regular'
        shopper.profile.returnChance = 0
      })
      const observedPhases = new Map(crowd.map(shopper => [shopper, new Set([shopper.phase])]))

      for (let frame = 0; frame < 7200 && crowd.some(shopper => state.shoppers.includes(shopper)); frame++) {
        game.step(0.05)
        for (const shopper of crowd) observedPhases.get(shopper)!.add(shopper.phase)
      }

      expect(state.served).toBe(crowd.length)
      for (const shopper of crowd) {
        expect(observedPhases.get(shopper)?.has('shop')).toBe(true)
        expect(observedPhases.get(shopper)?.has('queue')).toBe(true)
        expect(observedPhases.get(shopper)?.has('leave')).toBe(true)
        expect(shopper.items.length).toBeGreaterThan(0)
        expect(shopper.scanned).toBe(shopper.items.length)
        expect(state.shoppers).not.toContain(shopper)
        expect(shopper.root.parent).toBeNull()
      }
    })
  })

  it('reports shopper movement and recovery diagnostics through debugShoppers()', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.target.set(1, 0, 2)
    shopper.path = [new THREE.Vector3(1, 0, 2)]
    shopper.velocity.set(3, 0, 4)
    shopper.blockedTimer = 0.7
    shopper.progressTimer = 1.2
    shopper.recoveryFailures = 3

    const [debug] = game.debugShoppers()
    expect(debug).toEqual({
      aiOrder: shopper.aiOrder,
      phase: shopper.phase,
      x: shopper.root.position.x,
      z: shopper.root.position.z,
      target: { x: 1, y: 0, z: 2 },
      targetDistance: shopper.root.position.distanceTo(shopper.target),
      withinReach: state.shopperWithinReach(shopper.root.position, shopper.target),
      pathLength: 1,
      pathIndex: 0,
      waypointDistance: shopper.root.position.distanceTo(new THREE.Vector3(1, 0, 2)),
      progressBaseline: null,
      speed: 5,
      blockedTimer: 0.7,
      progressTimer: 1.2,
      recoveryFailures: 3,
      repathCooldown: shopper.repathCooldown,
      shoppingIndex: shopper.shoppingIndex,
      planLength: shopper.shoppingPlan.length,
      itemCount: shopper.items.length,
      scannedCount: shopper.scanned,
      browseTimer: shopper.timer,
      queueTimer: shopper.queueTimer,
      checkoutStage: shopper.checkoutStage,
      cashierSeconds: state.cashierSeconds,
      rootVisible: true,
      rootAttached: true,
    })
  })

  it('does not animate shopper gait below the real-motion thresholds', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.phase = 'queue'
    shopper.target.copy(shopper.root.position).add(new THREE.Vector3(0, 0, -0.19))
    shopper.path = []
    shopper.arms.forEach((arm: THREE.Group) => { arm.rotation.x = 1 })
    shopper.legs.forEach((leg: THREE.Group) => { leg.rotation.x = 1 })
    const start = shopper.root.position.clone()
    const animationTime = shopper.animationTime

    state.updateShoppers(0.05)

    expect(shopper.root.position.toArray()).toEqual(start.toArray())
    expect(shopper.animationTime).toBe(animationTime)
    expect(shopper.arms.every((arm: THREE.Group) => arm.rotation.x < 1)).toBe(true)
    expect(shopper.legs.every((leg: THREE.Group) => leg.rotation.x < 1)).toBe(true)

    shopper.phase = 'shop'
    shopper.target.copy(shopper.root.position).add(new THREE.Vector3(0, 0, -2))
    shopper.path = [shopper.root.position.clone().add(new THREE.Vector3(0.5, 0, 0))]
    shopper.repathCooldown = 1
    shopper.arms.forEach((arm: THREE.Group) => { arm.rotation.x = 1 })
    shopper.legs.forEach((leg: THREE.Group) => { leg.rotation.x = 1 })
    const beforeSmallStep = shopper.root.position.clone()
    const beforeHeading = shopper.root.rotation.y
    state.chooseShopperVelocity = () => new THREE.Vector3(0.2, 0, 0)

    state.updateShoppers(0.05)

    expect(shopper.root.position.distanceTo(beforeSmallStep)).toBeGreaterThan(0)
    expect(shopper.animationTime).toBe(animationTime)
    expect(shopper.root.rotation.y).toBe(beforeHeading)
    expect(shopper.arms.every((arm: THREE.Group) => Math.abs(arm.rotation.x) < 1)).toBe(true)
    expect(shopper.legs.every((leg: THREE.Group) => Math.abs(leg.rotation.x) < 1)).toBe(true)
  })

  it('keeps moving through a route waypoint at the exact arrival radius', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.phase = 'leave'
    shopper.root.position.set(1.09, 0, 8.56)
    shopper.target.set(3.4, 0, 11.15)
    shopper.path = [new THREE.Vector3(1.12, 0, 8.8), new THREE.Vector3(3.36, 0, 11.04), shopper.target.clone()]
    shopper.pathIndex = 0
    shopper.repathCooldown = 1

    state.updateShoppers(0.05)

    expect(shopper.root.position.distanceTo(new THREE.Vector3(1.09, 0, 8.56))).toBeGreaterThan(0.05)
  })

  it('lets a briefly blocked shopper recover and resume the normal shopping trip', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    expect(shopper).toBeDefined()
    shopper.profile.returnChance = 0
    const originalVelocity = state.chooseShopperVelocity
    state.chooseShopperVelocity = () => new THREE.Vector3()
    shopper.lastGoalDistance = shopper.path[shopper.pathIndex].distanceTo(shopper.root.position)
    shopper.progressTimer = 1.31
    shopper.repathCooldown = 0
    state.updateShoppers(0.1)
    expect(shopper.phase).toBe('shop')
    expect(shopper.recoveryFailures).toBeLessThan(4)

    state.chooseShopperVelocity = originalVelocity
    for (let frame = 0; frame < 2400 && shopper.phase === 'shop'; frame++) state.updateShoppers(0.05)
    expect(shopper.phase).toBe('queue')
    expect(shopper.items.length).toBeGreaterThan(0)
  })

  it('counts a stationary shopper stall exactly once per frame without moving or teleporting the shopper', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.phase = 'leave'
    shopper.root.position.set(0, 0, 0)
    shopper.target.set(0, 0, 8)
    shopper.path = [shopper.target.clone()]
    shopper.pathIndex = 0
    shopper.repathCooldown = 10
    shopper.progressTimer = 0
    shopper.blockedTimer = 0
    shopper.lastGoalDistance = shopper.target.distanceTo(shopper.root.position)
    state.chooseShopperVelocity = () => new THREE.Vector3()
    const start = shopper.root.position.clone()

    state.updateShoppers(0.1)
    expect(shopper.progressTimer).toBeCloseTo(0.1, 6)
    expect(shopper.blockedTimer).toBeCloseTo(0.1, 6)
    state.updateShoppers(0.1)
    expect(shopper.progressTimer).toBeCloseTo(0.2, 6)
    expect(shopper.blockedTimer).toBeCloseTo(0.2, 6)
    expect(shopper.root.position.toArray()).toEqual(start.toArray())
  })

  it('accumulates failures when replanning repeatedly returns a route but the shopper cannot move', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.phase = 'leave'
    shopper.root.position.set(0, 0, 0)
    shopper.target.set(0, 0, 8)
    shopper.path = [shopper.target.clone()]
    shopper.pathIndex = 0
    shopper.repathCooldown = 0
    shopper.lastGoalDistance = Number.POSITIVE_INFINITY
    state.chooseShopperVelocity = () => new THREE.Vector3()
    state.repathAroundFixture = (customer: any) => { customer.path = [customer.target.clone()]; customer.pathIndex = 0; return true }
    const start = shopper.root.position.clone()

    for (let frame = 0; frame < 200 && state.shoppers.includes(shopper); frame++) state.updateShoppers(0.1)

    expect(state.shoppers).not.toContain(shopper)
    expect(shopper.root.parent).toBeNull()
    expect(shopper.root.position.toArray()).toEqual(start.toArray())
  })

  it('buys from a clear display approach inside the accepted route-arrival radius', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.profile.returnChance = 0
    const stop = shopper.shoppingPlan[0]
    expect(stop).toBeDefined()
    const front = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), stop.fixture.yaw)
    const approach = state.getFixtureApproachPoint(stop.fixture, shopper.root.position)
    expect(approach).toBeDefined()
    const fixtureCenter = new THREE.Vector3(stop.fixture.x, 0, stop.fixture.z)
    const blockedStart = fixtureCenter.clone().addScaledVector(front, 0.8)
    const blockedTarget = fixtureCenter.clone().addScaledVector(front, 0.3)
    expect(state.shopperRouteReaches([], blockedStart, blockedTarget)).toBe(false)
    expect(state.shopperRouteReaches([blockedStart.clone()], blockedStart, blockedTarget)).toBe(false)
    shopper.target.copy(approach!)
    // Model a shopper whose route ended 0.55 m short of the display target.
    shopper.root.position.copy(approach!).addScaledVector(front, 0.55)
    shopper.path = [shopper.root.position.clone()]
    shopper.pathIndex = 0
    shopper.timer = 0.01

    state.updateShoppers(0.02)
    expect(shopper.items).toContain(stop.id)
  })

  it('redirects a shopper with repeatedly unreachable routes without teleporting them', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    const target = new THREE.Vector3(7, 0, 0)
    for (const distance of [0.5, 0.6]) {
      const start = target.clone().add(new THREE.Vector3(0, 0, distance))
      expect(state.shopperRouteReaches([], start, target)).toBe(true)
    }
    const outside = target.clone().add(new THREE.Vector3(0, 0, 0.73))
    expect(state.shopperRouteReaches([], outside, target)).toBe(false)

    state.spawnShopper()
    const shopper = state.shoppers[0]
    shopper.phase = 'shop'
    shopper.target.copy(shopper.root.position).add(new THREE.Vector3(0.73, 0, 0))
    const blockedTarget = shopper.target.clone()
    shopper.path = []
    shopper.pathIndex = 0
    shopper.progressTimer = 1.5
    shopper.repathCooldown = 0
    state.recoverShopperPath = () => false
    state.repathAroundFixture = () => false
    const before = shopper.root.position.clone()
    for (let frame = 0; frame < 80 && shopper.phase !== 'leave'; frame++) state.updateShoppers(0.1)
    expect(state.shoppers).toContain(shopper)
    expect(shopper.target.distanceTo(blockedTarget)).toBeGreaterThan(0.2)
    expect(shopper.phase).toBe('leave')
    expect(shopper.root.position.toArray()).toEqual(before.toArray())
  })

  it('assigns different reachable service points when shoppers choose the same fixture', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    const fixture = { id: 'shelf', x: 7, z: 0, yaw: 0 }
    const from = new THREE.Vector3(7, 0, 4)
    const first = state.getFixtureApproachPoint(fixture, from)
    expect(first).toBeDefined()
    state.shoppers.push({
      phase: 'shop', shoppingPlan: [{ id: 'rice', fixture }], shoppingIndex: 0,
      root: { position: first!.clone() }, target: first!.clone(),
    })

    const second = state.getFixtureApproachPoint(fixture, from)
    expect(second).toBeDefined()
    expect(second!.distanceTo(first!)).toBeGreaterThan(0.25)
  })

  it('steers to the side of a shopper directly ahead instead of stopping', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    const moving = {
      root: { position: new THREE.Vector3(0, 0, 0) },
      velocity: new THREE.Vector3(), avoidanceSide: 1,
    }
    const blocker = {
      root: { position: new THREE.Vector3(0, 0, 0.5) },
      velocity: new THREE.Vector3(),
    }
    state.shoppers.push(moving, blocker)

    const velocity = state.chooseShopperVelocity(moving, new THREE.Vector3(0, 0, 1), 1.5, 0.1)
    expect(velocity.length()).toBeCloseTo(1.5, 5)
    expect(velocity.x).toBeGreaterThan(0.1)
    expect(velocity.z).toBeGreaterThan(0)
  })

  it('replans a blocked shopping stop to another reachable stocked product', () => {
    withTestInventory(40, () => {
      const game = createGame()
      const state = game as unknown as TestGameState
      state.spawnShopper()
      const shopper = state.shoppers[0]
      state.stockReservations.clear()
      const rice = products.find(product => product.id === 'rice')!
      const alternateFixture = state.addPlacedFixture('shelf', 9, -2, 0)
      state.addShelfProducts(rice, 1, alternateFixture)
      const blockedFixture = { id: 'shelf', x: -99, z: -99, yaw: 0 }
      shopper.phase = 'shop'
      shopper.shoppingPlan = [{ id: 'missing-product', fixture: blockedFixture }]
      shopper.shoppingIndex = 0
      shopper.recoveryFailures = 2
      shopper.path = []

      state.updateShoppers(0.1)

      const replannedId = shopper.shoppingPlan[0].id
      expect(replannedId).not.toBe('missing-product')
      expect(shopper.shoppingPlan[0].fixture).not.toBe(blockedFixture)
      expect(shopper.shoppingPlan[0].fixture.displayedProducts.some((display: { id: string }) => display.id === replannedId)).toBe(true)
      expect(shopper.recoveryFailures).toBe(3)
      expect(shopper.phase).toBe('shop')
    })
  })

  it('approaches grocery, fridge, and produce fixtures from their service face, including rotated fixtures', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    const dimensions: Record<string, { width: number; depth: number }> = {
      shelf: { width: 1.7, depth: 1.25 },
      fridge: { width: 2.1, depth: 1.2 },
      produce: { width: 1.7, depth: 1.15 },
    }
    for (const id of ['shelf', 'fridge', 'produce']) {
      for (const yaw of [0, Math.PI / 2]) {
        const fixture = { id, x: 7, z: 0, yaw }
        const front = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
        const from = new THREE.Vector3(7, 0, 0).addScaledVector(front, 4)
        const approach = state.getFixtureApproachPoint(fixture, from)
        expect(approach, `${id} at yaw ${yaw} should have a reachable service point`).toBeDefined()
        const offset = approach!.sub(new THREE.Vector3(fixture.x, 0, fixture.z))
        expect(offset.dot(front)).toBeGreaterThan(0.8)
        expect(offset.length()).toBeCloseTo(dimensions[id].depth / 2 + 0.52, 5)
      }
    }
  })
})
