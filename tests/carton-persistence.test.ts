import { describe, expect, it } from 'vitest'
import { parseGameSave } from '../src/game/persistence'

const baseSave = () => ({
  version: 1,
  cash: 250,
  revenue: 0,
  served: 0,
  level: 1,
  shopOpen: true,
  player: { x: 0, z: 21, yaw: 0, avatarYaw: Math.PI, pitch: 0, camera: 'third' },
  stock: [],
  fixtures: [],
  droppedFixtures: [],
  deliveries: [{ id: 'bread', qty: 6 }],
  carrying: { id: 'bread', qty: 0, opened: true },
  dropped: [{ id: 'rice', qty: 0, x: -2, z: 20, opened: true }],
  carryingFixture: null,
})

describe('delivery carton save data', () => {
  it('preserves empty open cartons and outdoor player positions', () => {
    const save = parseGameSave(JSON.stringify(baseSave()))

    expect(save?.player.z).toBe(21)
    expect(save?.carrying).toEqual({ id: 'bread', qty: 0, opened: true })
    expect(save?.dropped).toEqual([{ id: 'rice', qty: 0, x: -2, z: 20, opened: true }])
    expect(save?.deliveries).toEqual([{ id: 'bread', qty: 6 }])
  })

  it('rejects negative carton quantities and clamps out-of-world positions', () => {
    const data = baseSave()
    data.player.x = 5000
    data.player.z = 5000
    data.carrying.qty = -1
    data.dropped[0].qty = -1

    const save = parseGameSave(JSON.stringify(data))

    expect(save?.player.x).toBe(4900)
    expect(save?.player.z).toBe(4900)
    expect(save?.carrying).toBeNull()
    expect(save?.dropped).toEqual([])
  })
})
