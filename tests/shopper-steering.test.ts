import { describe, expect, it } from 'vitest'
import { chooseShopperSteeringVelocity, type ShopperSteeringAgent } from '../src/game/shopper-steering'

const clear = () => true

describe('predictive shopper steering', () => {
  it('keeps a clear path straight instead of introducing needless zig-zags', () => {
    const result = chooseShopperSteeringVelocity({
      id: 1, x: 0, z: 0, desiredX: 0, desiredZ: 1,
      speed: 1.4, dt: 1 / 60, side: 1, agents: [], canMove: clear,
    })
    expect(result.x).toBeCloseTo(0, 5)
    expect(result.z).toBeCloseTo(1.4, 5)
  })

  it('chooses a forward side-step when a higher-priority shopper blocks the direct path', () => {
    const agents: ShopperSteeringAgent[] = [
      { id: 1, x: 0, z: 0.72, vx: 0, vz: 0 },
    ]
    const result = chooseShopperSteeringVelocity({
      id: 2, x: 0, z: 0, desiredX: 0, desiredZ: 1,
      speed: 1.4, dt: 1 / 60, side: 1, agents, canMove: clear,
    })
    expect(result.x).toBeGreaterThan(0)
    expect(result.z).toBeGreaterThan(0)
    expect(result.z).toBeGreaterThanOrEqual(0)
  })

  it('never selects a backwards velocity and respects fixture clearance', () => {
    const result = chooseShopperSteeringVelocity({
      id: 2, x: 0, z: 0, desiredX: 0, desiredZ: 1,
      speed: 1.4, dt: 1 / 60, side: -1,
      agents: [{ id: 1, x: 0, z: 0.72, vx: 0, vz: 0 }],
      canMove: (x, z) => !(x < 0 && z > 0),
    })
    expect(result.z).toBeGreaterThanOrEqual(0)
    expect(result.x).toBeGreaterThanOrEqual(0)
  })

  it('returns zero when every forward candidate is blocked by a fixture', () => {
    const result = chooseShopperSteeringVelocity({
      id: 2, x: 0, z: 0, desiredX: 0, desiredZ: 1,
      speed: 1.4, dt: 1 / 60, side: 1, agents: [],
      canMove: () => false,
    })
    expect(result).toEqual({ x: 0, z: 0 })
  })
})
