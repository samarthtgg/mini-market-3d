import { describe, expect, it } from 'vitest'
import { productCatalog } from '../src/game/catalog'

describe('supermarket supplier catalog', () => {
  it('contains the original six products plus fifty more distinct, orderable Indian-market SKUs', () => {
    expect(productCatalog).toHaveLength(56)
    expect(new Set(productCatalog.map(product => product.id)).size).toBe(56)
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
})
