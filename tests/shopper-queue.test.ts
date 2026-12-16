import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Game } from '../src/game/game'
import type { Audio } from '../src/engine/audio'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'

type TestGameState = {
  shoppers: any[]
  spawnShopper: () => void
  refreshQueuePositions: () => void
  updateShoppers: (dt: number) => void
  sendShopperToExit: (shopper: any) => void
  getFixtureApproachPoint: (fixture: any, from: THREE.Vector3) => THREE.Vector3 | undefined
  chooseShopperVelocity: (...args: any[]) => THREE.Vector3
  repathAroundFixture: (shopper: any) => boolean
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
    stranded.path = []
    state.updateShoppers(0.1)
    expect(stranded.phase).toBe('leave')
    expect(stranded.root.position.z).toBeCloseTo(13.35)

    stranded.root.position.z = 15.2
    state.sendShopperToExit(stranded)
    state.updateShoppers(0.1)
    expect(state.shoppers).toContain(stranded)
  })

  it('keeps a shopper on the trip after a successful recovery and lets them buy from the display', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    state.spawnShopper()
    const shopper = state.shoppers[0]
    expect(shopper).toBeDefined()
    shopper.profile.returnChance = 0
    const originalVelocity = state.chooseShopperVelocity
    const originalRepath = state.repathAroundFixture

    // Simulate one transient pause. A successfully repaired route must not
    // count as a failed recovery or eject the customer.
    state.chooseShopperVelocity = () => new THREE.Vector3()
    state.repathAroundFixture = () => true
    shopper.progressTimer = 1.31
    shopper.repathCooldown = 0
    state.updateShoppers(0.1)
    expect(shopper.recoveryFailures).toBe(0)
    expect(shopper.phase).toBe('shop')
    expect(shopper.path.length).toBeGreaterThan(0)

    state.chooseShopperVelocity = originalVelocity
    state.repathAroundFixture = originalRepath
    for (let frame = 0; frame < 2400 && shopper.phase === 'shop'; frame++) state.updateShoppers(0.05)
    expect(shopper.phase).toBe('queue')
    expect(shopper.items.length).toBeGreaterThan(0)
  })

  it('approaches grocery, fridge, and produce fixtures from their service face, including rotated fixtures', () => {
    const game = createGame()
    const state = game as unknown as TestGameState
    for (const id of ['shelf', 'fridge', 'produce']) {
      for (const yaw of [0, Math.PI / 2]) {
        const fixture = { id, x: 7, z: 0, yaw }
        const front = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
        const from = new THREE.Vector3(7, 0, 0).addScaledVector(front, 4)
        const approach = state.getFixtureApproachPoint(fixture, from)
        expect(approach, `${id} at yaw ${yaw} should have a reachable service point`).toBeDefined()
        const offset = approach!.sub(new THREE.Vector3(fixture.x, 0, fixture.z))
        expect(offset.dot(front)).toBeGreaterThan(0.8)
      }
    }
  })
})
