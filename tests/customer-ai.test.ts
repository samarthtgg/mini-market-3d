import { describe, expect, it } from 'vitest'
import { createShopperProfile, scoreProductForShopper, shopperItemCount, type ShopperPersonality } from '../src/game/customer-ai'

const personalities: ShopperPersonality[] = ['regular', 'impatient', 'careful', 'random', 'family', 'elderly', 'premium', 'budget']

describe('supermarket shopper profiles', () => {
  it('creates each defined customer personality with distinctive pace, list size and patience', () => {
    const profiles = personalities.map((_, index) => createShopperProfile(() => (index + .1) / personalities.length))
    expect(profiles.map(profile => profile.personality)).toEqual(personalities)
    expect(profiles.find(profile => profile.personality === 'elderly')?.walkSpeed).toBeLessThan(.95)
    expect(profiles.find(profile => profile.personality === 'impatient')?.walkSpeed).toBeGreaterThan(2)
    expect(profiles.find(profile => profile.personality === 'family')).toMatchObject({ hasChild: true, minItems: 4 })
    expect(profiles.find(profile => profile.personality === 'impatient')?.queueLimit).toBeLessThan(profiles.find(profile => profile.personality === 'careful')?.queueLimit ?? 0)
  })

  it('keeps shopping lists within available stock and rewards promotions for value-conscious shoppers', () => {
    const budget = createShopperProfile(() => .91)
    const count = shopperItemCount(budget, 2, () => .99)
    expect(count).toBeLessThanOrEqual(2)
    expect(shopperItemCount(budget, 0, () => 0)).toBe(0)
    expect(scoreProductForShopper(budget, 8, 10, 'loss', true, .3)).toBeGreaterThan(scoreProductForShopper(budget, 14, 10, 'profit', false, .3))
  })
})
