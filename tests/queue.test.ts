import { describe, expect, it } from 'vitest'
import { isQueueFront, type QueueMember } from '../src/game/queue'

const members: QueueMember[] = [
  { id: 10, lane: -3.4, queueSlot: 0, phase: 'queue' },
  { id: 11, lane: -3.4, queueSlot: 1, phase: 'queue' },
  { id: 12, lane: -3.4, queueSlot: 2, phase: 'queue' },
  { id: 20, lane: 3.4, queueSlot: 0, phase: 'queue' },
  { id: 21, lane: 3.4, queueSlot: 1, phase: 'queue' },
  { id: 30, lane: -3.4, queueSlot: 0, phase: 'leave' },
]

describe('isQueueFront', () => {
  it('allows only the first waiting customer in a lane', () => {
    expect(isQueueFront(10, -3.4, members)).toBe(true)
    expect(isQueueFront(11, -3.4, members)).toBe(false)
    expect(isQueueFront(12, -3.4, members)).toBe(false)
  })

  it('keeps the two checkout lanes independent', () => {
    expect(isQueueFront(20, 3.4, members)).toBe(true)
    expect(isQueueFront(21, 3.4, members)).toBe(false)
  })

  it('ignores customers who have already left the queue', () => {
    expect(isQueueFront(30, -3.4, members)).toBe(false)
  })

  it('uses a deterministic id tie-breaker for duplicate slot corruption', () => {
    const duplicated = [
      { id: 12, lane: -3.4, queueSlot: 0, phase: 'queue' as const },
      { id: 11, lane: -3.4, queueSlot: 0, phase: 'queue' as const },
    ]
    expect(isQueueFront(11, -3.4, duplicated)).toBe(true)
    expect(isQueueFront(12, -3.4, duplicated)).toBe(false)
  })
})
