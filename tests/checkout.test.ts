import { describe, expect, it } from 'vitest'
import { CheckoutTransaction } from '../src/game/checkout'

const items = [
  { id: 'milk', name: 'Fresh Milk', color: '#fff', price: 32 },
  { id: 'milk', name: 'Fresh Milk', color: '#fff', price: 32 },
  { id: 'bread', name: 'Bakery Bread', color: '#c98', price: 40 },
]

describe('checkout transaction state machine', () => {
  it('groups scanned products and calculates subtotal, tax, discount, and total', () => {
    const transaction = new CheckoutTransaction(items, 'txn-test')
    expect(transaction.snapshot()).toMatchObject({ id: 'txn-test', stage: 'customer-arrives', subtotal: 104, tax: 5.2, discount: 0, total: 109.2, scanned: 0 })
    expect(transaction.lines).toEqual([
      { id: 'milk', name: 'Fresh Milk', color: '#fff', qty: 2, unitPrice: 32, subtotal: 64 },
      { id: 'bread', name: 'Bakery Bread', color: '#c98', qty: 1, unitPrice: 40, subtotal: 40 },
    ])
  })

  it('requires all items to scan before payment selection and completes exact cash', () => {
    const transaction = new CheckoutTransaction(items, 'cash-test')
    expect(transaction.selectPayment('cash')).toBe(false)
    expect(transaction.scanNext()).toBe(true)
    expect(transaction.scanNext()).toBe(true)
    expect(transaction.scanNext()).toBe(true)
    expect(transaction.stage).toBe('payment-selection')
    expect(transaction.selectPayment('cash')).toBe(true)
    expect(transaction.acceptCash(100)).toBe(false)
    expect(transaction.stage).toBe('processing')
    expect(transaction.acceptCash(110)).toBe(true)
    expect(transaction.stage).toBe('change')
    expect(transaction.changeDue).toBe(.8)
    expect(transaction.confirmChange()).toBe(true)
    expect(transaction.stage).toBe('completed')
    expect(transaction.confirmChange()).toBe(false)
  })

  it('supports card, contactless, and mobile approval with decline and retry', () => {
    for (const method of ['card', 'contactless', 'mobile'] as const) {
      const transaction = new CheckoutTransaction([{ id: 'rice', name: 'Rice', color: '#c90', price: 120 }], `${method}-test`)
      transaction.scanNext()
      expect(transaction.selectPayment(method)).toBe(true)
      expect(transaction.declineElectronic()).toBe(true)
      expect(transaction.stage).toBe('declined')
      expect(transaction.selectPayment(method)).toBe(true)
      expect(transaction.approveElectronic()).toBe(true)
      expect(transaction.stage).toBe('completed')
      expect(transaction.approveElectronic()).toBe(false)
    }
  })

  it('cancels an unfinished payment without entering completed state', () => {
    const transaction = new CheckoutTransaction([{ id: 'rice', name: 'Rice', color: '#c90', price: 120 }], 'cancel-test')
    transaction.scanNext()
    transaction.selectPayment('mobile')
    expect(transaction.cancel()).toBe(true)
    expect(transaction.stage).toBe('cancelled')
    expect(transaction.approveElectronic()).toBe(false)
  })

  it('requires exact returned change and marks an angry customer on a wrong amount', () => {
    const transaction = new CheckoutTransaction([{ id: 'rice', name: 'Rice', color: '#c90', price: 120 }], 'change-test')
    transaction.scanNext()
    transaction.selectPayment('cash')
    expect(transaction.acceptCash(200)).toBe(true)
    expect(transaction.changeDue).toBe(74)
    transaction.addChange(50)
    transaction.addChange(20)
    expect(transaction.confirmReturnedChange()).toBe(false)
    expect(transaction.customerMood).toBe('angry')
    transaction.addChange(4)
    expect(transaction.confirmReturnedChange()).toBe(true)
    expect(transaction.customerMood).toBe('happy')
  })

  it('accepts paise denominations and compares exact change in cents', () => {
    const transaction = new CheckoutTransaction([{ id: 'tea', name: 'Tea', color: '#c90', price: 10.35 }], 'paise-test')
    transaction.scanNext()
    transaction.selectPayment('cash')
    expect(transaction.acceptCash(20.5)).toBe(true)
    expect(transaction.changeDue).toBe(9.63)
    for (const denomination of [5, 2, 1, 1, .5, .1, .02]) transaction.addChange(denomination)
    expect(transaction.confirmReturnedChange()).toBe(false)
    transaction.addChange(.01)
    expect(transaction.confirmReturnedChange()).toBe(true)
    expect(transaction.stage).toBe('completed')
  })

  it('requires the typed card amount to equal the final bill', () => {
    const transaction = new CheckoutTransaction([{ id: 'soap', name: 'Soap', color: '#c90', price: 10.35 }], 'card-amount-test')
    transaction.scanNext()
    transaction.selectPayment('card')
    expect(transaction.approveElectronic(10.35)).toBe(false)
    expect(transaction.stage).toBe('processing')
    expect(transaction.cardEntered).toBe(10.35)
    expect(transaction.approveElectronic(10.87)).toBe(true)
    expect(transaction.stage).toBe('completed')
  })
})
