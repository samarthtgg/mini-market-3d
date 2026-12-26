/**
 * One-time 10-minute cash event. Every player gets ₹10,000 when the event starts. The event
 * runs on real time (Date.now) and ends exactly 10 minutes after it starts, even if the game
 * is paused or reloaded. Pure helpers: no DOM, no three.js, easy to test.
 */
export const CASH_EVENT_AMOUNT = 10000
export const CASH_EVENT_SECONDS = 600
export const CASH_EVENT_KEY = 'marketday.cashevent.v1'

export type CashEventState = { startedAt: number; endsAt: number }
export type CashEventStart = { state: CashEventState; grant: number }

/** Read the stored event. The end time is always start + 10 minutes, so an old save can't extend it. */
export function parseCashEvent(raw: string | null): CashEventState | null {
  if (!raw) return null
  try {
    const data: unknown = JSON.parse(raw)
    if (!data || typeof data !== 'object') return null
    const startedAt = (data as { startedAt?: unknown }).startedAt
    if (typeof startedAt !== 'number' || !Number.isFinite(startedAt) || startedAt <= 0) return null
    return { startedAt, endsAt: startedAt + CASH_EVENT_SECONDS * 1000 }
  } catch {
    return null
  }
}

/** Start the event once. A second call returns the stored event and grants no more cash. */
export function startCashEvent(raw: string | null, now: number): CashEventStart {
  const existing = parseCashEvent(raw)
  if (existing) return { state: existing, grant: 0 }
  return { state: { startedAt: now, endsAt: now + CASH_EVENT_SECONDS * 1000 }, grant: CASH_EVENT_AMOUNT }
}

/** Start a timed event once with a custom grant amount. A second call grants no more cash. */
export function startCashGrantEvent(raw: string | null, now: number, amount: number): CashEventStart {
  const existing = parseCashEvent(raw)
  if (existing) return { state: existing, grant: 0 }
  return { state: { startedAt: now, endsAt: now + CASH_EVENT_SECONDS * 1000 }, grant: amount }
}

/** Whole seconds left in the event, or 0 when it is over. */
export function cashEventRemaining(state: CashEventState | null, now: number): number {
  return state ? Math.max(0, Math.ceil((state.endsAt - now) / 1000)) : 0
}
