import { describe, expect, it } from 'vitest'
import { ShopperNavigation } from '../src/game/shopper-navigation'

describe('Recast shopper navigation', () => {
  it('moves an agent on the generated floor and preserves it through a fixture rebuild', async () => {
    const navigation = new ShopperNavigation()
    await navigation.initialize()
    expect(navigation.ready).toBe(true)
    expect(navigation.addAgent('shopper-a', { x: -4, y: 0, z: 0 }, {
      radius: .28,
      height: 1.8,
      maxSpeed: 1.5,
      maxAcceleration: 6,
      separationWeight: 2,
    })).toBe(true)
    expect(navigation.setTarget('shopper-a', { x: 4, y: 0, z: 0 })).toBe(true)
    for (let i = 0; i < 180; i++) navigation.update(1 / 30)
    const moved = navigation.snapshot('shopper-a')!
    expect(moved.position.x).toBeGreaterThan(-1)
    expect(moved.progress).toBeGreaterThan(1)

    navigation.rebuildForFixtures([{ x: 0, z: 3, width: 2, depth: 1, yaw: Math.PI / 2 }])
    const preserved = navigation.snapshot('shopper-a')!
    expect(preserved.position.x).toBeCloseTo(moved.position.x, 1)
    expect(preserved.hasTarget).toBe(true)
  })

  it('reaches the outside exit target without lifting the agent above the floor', async () => {
    const navigation = new ShopperNavigation()
    await navigation.initialize()
    expect(navigation.addAgent('leaving-shopper', { x: 0, y: 0, z: 8.8 }, {
      radius: .28,
      height: 1.8,
      maxSpeed: 1.8,
      maxAcceleration: 7,
      separationWeight: 2,
    })).toBe(true)
    expect(navigation.setTarget('leaving-shopper', { x: 0, y: 0, z: 14.8 })).toBe(true)
    for (let i = 0; i < 240; i++) navigation.update(1 / 30)
    const leaving = navigation.snapshot('leaving-shopper')!
    expect(leaving.position.z).toBeGreaterThan(13.8)
    expect(leaving.position.y).toBeCloseTo(0, 4)
    expect(leaving.velocity.y).toBeCloseTo(0, 4)
  })
})
