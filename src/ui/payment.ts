export const normalizePaymentInput = (value: string): string => {
  const filtered = value.replace(/[^0-9.]/g, '')
  const decimal = filtered.indexOf('.')
  if (decimal < 0) return filtered
  return `${filtered.slice(0, decimal)}.${filtered.slice(decimal + 1).replace(/\./g, '')}`
}

export const parsePaymentAmount = (value: string): number | null => {
  const normalized = normalizePaymentInput(value).trim()
  if (!normalized || normalized === '.') return null
  const amount = Number(normalized)
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : null
}
