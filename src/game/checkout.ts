export type CheckoutVector = { x: number; y: number; z: number }

export type CheckoutItem = {
  id: string
  name: string
  price: number
  barcodeId: string
  scanned: boolean
}

export type ScanDecision =
  | { kind: 'waiting'; reason: 'zone' | 'angle' | 'hold' }
  | { kind: 'turn-barcode' }
  | { kind: 'already-scanned' }
  | { kind: 'scanned'; price: number }

export const SCAN_HOLD_SECONDS = 0.3
export const TURN_BARCODE_SECONDS = 2
export const BARCODE_MAX_ANGLE = Math.PI / 4

export const barcodeIdFor = (id: string): string => `MD-${id.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)}`

const dot = (a: CheckoutVector, b: CheckoutVector): number => a.x * b.x + a.y * b.y + a.z * b.z
const length = (v: CheckoutVector): number => Math.hypot(v.x, v.y, v.z)

export const barcodeFacesScanner = (barcodeNormal: CheckoutVector, scannerNormal: CheckoutVector): boolean => {
  const denominator = length(barcodeNormal) * length(scannerNormal)
  return denominator > 0 && dot(barcodeNormal, scannerNormal) / denominator >= Math.cos(BARCODE_MAX_ANGLE)
}

export const evaluateScan = (item: CheckoutItem, inZone: boolean, facesScanner: boolean, heldSeconds: number, awaySeconds: number): ScanDecision => {
  if (item.scanned) return { kind: 'already-scanned' }
  if (!inZone) return { kind: 'waiting', reason: 'zone' }
  if (!facesScanner) return awaySeconds >= TURN_BARCODE_SECONDS ? { kind: 'turn-barcode' } : { kind: 'waiting', reason: 'angle' }
  if (heldSeconds < SCAN_HOLD_SECONDS) return { kind: 'waiting', reason: 'hold' }
  return { kind: 'scanned', price: item.price }
}

export const CASH_DENOMINATIONS = [5, 10, 20, 50, 100, 200, 500] as const
export const COIN_DENOMINATIONS = [0.05, 0.1, 0.2, 0.5] as const

export const roundMoney = (amount: number): number => Math.round((amount + Number.EPSILON) * 100) / 100

export const cashChange = (total: number, given: number): { valid: boolean; change: number } => {
  const paid = roundMoney(given)
  const due = roundMoney(total)
  return { valid: paid + 0.005 >= due, change: roundMoney(Math.max(0, paid - due)) }
}

export const exactChange = (due: number, given: number): boolean => roundMoney(due) === roundMoney(given)

export const addDenomination = (current: number, denomination: number): number => roundMoney(Math.max(0, current) + denomination)

export const denominationTotal = (denominations: readonly number[]): number => roundMoney(denominations.reduce((sum, denomination) => sum + denomination, 0))
