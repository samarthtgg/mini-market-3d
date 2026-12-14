export type PaymentMethod = 'cash' | 'card' | 'contactless' | 'mobile'
export type CheckoutStage = 'customer-arrives' | 'scanning' | 'payment-selection' | 'processing' | 'change' | 'completed' | 'declined' | 'cancelled'

export type CheckoutLine = {
  id: string
  name: string
  color: string
  qty: number
  unitPrice: number
  subtotal: number
}

export type CheckoutSnapshot = {
  id: string
  stage: CheckoutStage
  lines: CheckoutLine[]
  scanned: number
  scannedSubtotal: number
  subtotal: number
  tax: number
  discount: number
  total: number
  method?: PaymentMethod
  cardEntered: number
  cashReceived: number
  changeDue: number
  changeReturned: number
  wrongChange: boolean
  customerMood: 'neutral' | 'happy' | 'angry'
  message: string
}

export type CheckoutItem = { id: string; name: string; color: string; price: number }

const money = (value: number): number => Math.max(0, Math.round(value * 100) / 100)

/**
 * Pure checkout domain state. Game rendering, audio, and inventory settlement stay outside this
 * class so payment retries cannot accidentally duplicate revenue or move a customer early.
 */
export class CheckoutTransaction {
  readonly id: string
  readonly lines: CheckoutLine[]
  readonly subtotal: number
  readonly tax: number
  readonly discount: number
  readonly total: number
  private readonly itemPrices: number[]
  stage: CheckoutStage = 'customer-arrives'
  scanned = 0
  scannedSubtotal = 0
  method?: PaymentMethod
  cardEntered = 0
  cashReceived = 0
  changeDue = 0
  changeReturned = 0
  wrongChange = false
  customerMood: 'neutral' | 'happy' | 'angry' = 'neutral'
  message = 'Customer arrived at checkout.'

  constructor(items: CheckoutItem[], id = `txn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`) {
    this.id = id
    const grouped = new Map<string, CheckoutLine>()
    for (const item of items) {
      const existing = grouped.get(item.id)
      if (existing) {
        existing.qty += 1
        existing.subtotal = money(existing.qty * existing.unitPrice)
      } else grouped.set(item.id, { id: item.id, name: item.name, color: item.color, qty: 1, unitPrice: money(item.price), subtotal: money(item.price) })
    }
    this.lines = [...grouped.values()]
    this.itemPrices = items.map(item => money(item.price))
    this.subtotal = money(this.lines.reduce((sum, line) => sum + line.subtotal, 0))
    this.discount = 0
    this.tax = money(this.subtotal * 0.05)
    this.total = money(this.subtotal + this.tax - this.discount)
  }

  scanNext(): boolean {
    if (this.stage === 'customer-arrives') this.stage = 'scanning'
    if (this.stage !== 'scanning' || this.scanned >= this.lines.reduce((sum, line) => sum + line.qty, 0)) return false
    this.scanned += 1
    this.scannedSubtotal = money(this.scannedSubtotal + this.itemPrices[this.scanned - 1])
    this.message = `Scanned ${this.scanned} of ${this.lines.reduce((sum, line) => sum + line.qty, 0)} items.`
    if (this.scanned >= this.lines.reduce((sum, line) => sum + line.qty, 0)) {
      this.stage = 'payment-selection'
      this.message = 'Choose a payment method.'
    }
    return true
  }

  selectPayment(method: PaymentMethod): boolean {
    if (this.stage !== 'payment-selection' && this.stage !== 'declined' && this.stage !== 'cancelled') return false
    this.method = method
    this.stage = method === 'cash' ? 'processing' : 'processing'
    this.message = method === 'cash' ? `Enter cash of ₹${this.total.toFixed(2)} or more.` : 'Processing payment…'
    return true
  }

  acceptCash(amount: number): boolean {
    if (this.method !== 'cash' || (this.stage !== 'processing' && this.stage !== 'change')) return false
    const tender = money(amount)
    if (tender < this.total) {
      this.cashReceived = tender
      this.changeDue = money(this.total - tender)
      this.message = `Insufficient cash. ₹${this.changeDue.toFixed(2)} more required.`
      return false
    }
    this.cashReceived = tender
    this.changeDue = money(tender - this.total)
    this.changeReturned = 0
    this.wrongChange = false
    this.stage = this.changeDue > 0 ? 'change' : 'completed'
    this.message = this.changeDue > 0 ? `Return ₹${this.changeDue.toFixed(2)} change.` : 'Cash accepted.'
    return true
  }

  approveElectronic(amount = this.total): boolean {
    if (!this.method || this.method === 'cash' || this.stage !== 'processing') return false
    this.cardEntered = money(amount)
    if (this.cardEntered !== this.total) {
      this.message = `Enter exactly ₹${this.total.toFixed(2)} to approve this card payment.`
      return false
    }
    this.stage = 'completed'
    this.message = 'Payment approved.'
    return true
  }

  declineElectronic(): boolean {
    if (!this.method || this.method === 'cash' || this.stage !== 'processing') return false
    this.stage = 'declined'
    this.message = 'Payment declined. Choose another method or retry.'
    return true
  }

  confirmChange(): boolean {
    if (this.stage !== 'change') return false
    this.changeReturned = this.changeDue
    this.wrongChange = false
    this.customerMood = 'happy'
    this.stage = 'completed'
    this.message = 'Change returned. Payment complete.'
    return true
  }

  addChange(amount: number): boolean {
    if (this.stage !== 'change') return false
    this.changeReturned = money(this.changeReturned + Math.max(0, amount))
    this.message = `Change placed ₹${this.changeReturned.toFixed(2)} of ₹${this.changeDue.toFixed(2)}.`
    return true
  }

  confirmReturnedChange(): boolean {
    if (this.stage !== 'change') return false
    if (money(this.changeReturned) !== money(this.changeDue)) {
      this.wrongChange = true
      this.customerMood = 'angry'
      this.message = `Wrong change. Return exactly ₹${this.changeDue.toFixed(2)}.`
      return false
    }
    return this.confirmChange()
  }

  cancel(): boolean {
    if (this.stage === 'completed' || this.stage === 'cancelled') return false
    this.stage = 'cancelled'
    this.message = 'Payment cancelled. Customer is waiting.'
    return true
  }

  snapshot(): CheckoutSnapshot {
    return {
      id: this.id,
      stage: this.stage,
      lines: this.lines.map(line => ({ ...line })),
      scanned: this.scanned,
      scannedSubtotal: this.scannedSubtotal,
      subtotal: this.subtotal,
      tax: this.tax,
      discount: this.discount,
      total: this.total,
      method: this.method,
      cardEntered: this.cardEntered,
      cashReceived: this.cashReceived,
      changeDue: this.changeDue,
      changeReturned: this.changeReturned,
      wrongChange: this.wrongChange,
      customerMood: this.customerMood,
      message: this.message,
    }
  }
}
