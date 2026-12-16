import { describe, expect, it } from 'vitest'
import { addDenomination, barcodeFacesScanner, barcodeIdFor, cashChange, denominationTotal, evaluateScan, exactChange, type CheckoutItem } from '../src/game/checkout'

const item = (scanned = false): CheckoutItem => ({ id: 'cola', name: 'Cola', price: 61.75, barcodeId: barcodeIdFor('cola'), scanned })

describe('3D checkout rules', () => {
  it('accepts only a barcode facing the scanner within 45 degrees', () => {
    expect(barcodeFacesScanner({ x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: -1 })).toBe(true)
    expect(barcodeFacesScanner({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: -1 })).toBe(false)
  })

  it('requires the item to remain in the scan zone for 0.3 seconds', () => {
    expect(evaluateScan(item(), true, true, 0.29, 0).kind).toBe('waiting')
    expect(evaluateScan(item(), true, true, 0.3, 0)).toEqual({ kind: 'scanned', price: 61.75 })
    expect(evaluateScan(item(), true, false, 0, 2).kind).toBe('turn-barcode')
  })

  it('rejects a second scan and computes exact change in paise precision', () => {
    expect(evaluateScan(item(true), true, true, 1, 0).kind).toBe('already-scanned')
    expect(cashChange(51, 51)).toEqual({ valid: true, change: 0 })
    expect(cashChange(51, 76)).toEqual({ valid: true, change: 25 })
    expect(cashChange(51, 20).valid).toBe(false)
    expect(exactChange(25, 25)).toBe(true)
    expect(exactChange(25, 20)).toBe(false)
  })

  it('adds drawer denominations without floating point drift', () => {
    expect(addDenomination(addDenomination(0, 0.1), 0.2)).toBe(0.3)
    expect(denominationTotal([0.05, 0.1, 0.2, 50])).toBe(50.35)
  })
})
