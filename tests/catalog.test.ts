import { describe, expect, it } from 'vitest'
import { productCatalog } from '../src/game/catalog'
import { productPhoto } from '../src/ui/product-photo'

describe('supermarket supplier catalog', () => {
  it('contains the original six products plus fifty more distinct, orderable Indian-market SKUs', () => {
    expect(productCatalog).toHaveLength(71)
    expect(new Set(productCatalog.map(product => product.id)).size).toBe(71)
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
