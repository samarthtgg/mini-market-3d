import { describe, expect, it } from 'vitest'
import { normalizePaymentInput, parsePaymentAmount } from '../src/ui/payment'

describe('payment amount input', () => {
  it('keeps a decimal point and digits after it while editing', () => {
    expect(normalizePaymentInput('61.75')).toBe('61.75')
    expect(normalizePaymentInput('61..75')).toBe('61.75')
    expect(normalizePaymentInput('₹61.75')).toBe('61.75')
  })

  it('parses decimal amounts only when payment is submitted', () => {
    expect(parsePaymentAmount('61.75')).toBe(61.75)
    expect(parsePaymentAmount('')).toBeNull()
    expect(parsePaymentAmount('.')).toBeNull()
    expect(parsePaymentAmount('61.75.0')).toBe(61.75)
  })
})
