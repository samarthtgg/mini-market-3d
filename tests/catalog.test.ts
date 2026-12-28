import { describe, expect, it } from 'vitest'
import { productCatalog } from '../src/game/catalog'
import { DAY_NIGHT, decorCatalog, isNightAt } from '../src/game/game'
import { productPhoto } from '../src/ui/product-photo'

describe('supermarket supplier catalog', () => {
  it('contains distinct, orderable Indian-market SKUs, including 30 books', () => {
    expect(productCatalog).toHaveLength(101)
    expect(new Set(productCatalog.map(product => product.id)).size).toBe(101)
    expect(productCatalog.filter(product => product.category === 'Books')).toHaveLength(30)
    expect(productCatalog.slice(0, 6).map(product => product.id)).toEqual(['rice', 'masala', 'milk', 'juice', 'bread', 'banana'])
    for (const product of productCatalog) {
      expect(product.name.trim().length).toBeGreaterThan(0)
      expect(product.cost).toBeGreaterThan(0)
      expect(product.price).toBeGreaterThan(product.cost)
      expect(product.max).toBeGreaterThanOrEqual(product.qty)
      expect(product.form).toBeTruthy()
      expect(product.unit).toBeTruthy()
    }
  })

  it('keeps the 20 original decorations and adds 10 light styles plus 5 strong wall lights with quality-tier prices', () => {
    expect(decorCatalog).toHaveLength(35)
    expect(new Set(decorCatalog.map(item => item.id)).size).toBe(35)
    expect(decorCatalog.slice(0, 20).map(item => item.id)).toEqual([
      'potted-palm', 'hanging-ferns', 'flower-vase', 'welcome-rug', 'checkout-runner-rug',
      'floor-lamp', 'pendant-light', 'fairy-lights', 'wall-clock', 'framed-art', 'offer-poster',
      'chalkboard-menu', 'wooden-bench', 'round-plant-stand', 'hanging-bunting', 'window-decals',
      'mini-fountain', 'aquarium-table', 'mascot-statue', 'festival-marigold-garland',
    ])
    const lightTier = ['led-cove-strip', 'festival-string-lights', 'warm-fairy-curtain', 'paper-lantern-string', 'neon-open-sign', 'track-spotlights', 'arc-floor-lamp', 'glowing-wall-sign', 'cluster-pendant-lamps', 'crystal-chandelier']
    expect(decorCatalog.slice(20, 30).map(item => item.id)).toEqual(lightTier)
    const lightPrices = lightTier.map(id => decorCatalog.find(item => item.id === id)!.cost)
    expect(lightPrices).toEqual([...lightPrices].sort((a, b) => a - b))
    expect(new Set(lightPrices).size).toBe(10)
    const wallLightTier = ['wall-sconce-light', 'twin-wall-sconce', 'triple-wall-sconce', 'wall-floodlight', 'mega-wall-floodlight']
    expect(decorCatalog.slice(30).map(item => item.id)).toEqual(wallLightTier)
    const wallLightPrices = wallLightTier.map(id => decorCatalog.find(item => item.id === id)!.cost)
    expect(wallLightPrices).toEqual([...wallLightPrices].sort((a, b) => a - b))
    expect(new Set(wallLightPrices).size).toBe(5)
    for (const item of decorCatalog) {
      expect(item.name.trim().length).toBeGreaterThan(0)
      expect(item.cost).toBeGreaterThan(0)
    }
  })

  it('runs a 15 minute day and 15 minute night cycle', () => {
    expect(DAY_NIGHT.daySeconds).toBe(900)
    expect(DAY_NIGHT.nightSeconds).toBe(900)
    expect(DAY_NIGHT.cycleSeconds).toBe(1800)
    expect(isNightAt(0)).toBe(false)
    expect(isNightAt(899.99)).toBe(false)
    expect(isNightAt(900)).toBe(true)
    expect(isNightAt(1799.99)).toBe(true)
    expect(isNightAt(1800)).toBe(false)
  })

  it('creates distinct product packshot thumbnails with readable SKU names', () => {
    const photos = productCatalog.map(product => productPhoto(product))
    expect(new Set(photos).size).toBe(productCatalog.length)
    for (const [index, product] of productCatalog.entries()) {
      expect(photos[index]).toMatch(/^data:image\/svg\+xml;charset=utf-8,/)
      const svg = decodeURIComponent(photos[index].split(',')[1])
      expect(svg).toContain('<svg')
      expect(svg).toContain(product.name.trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 18))
    }
  })
})
