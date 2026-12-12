export type QueueLane = -1 | 1
export type QueueReservation = { shopperId: string; lane: QueueLane; slot: number; target: { x: number; y: number; z: number }; checkout: { x: number; y: number; z: number } }

type Entry = { shopperId: string; lane: QueueLane; order: number; reservation?: QueueReservation }

const BASE_Z = 8.65
const SPACING = 1.25
const LANE_X = 3.4
const CHECKOUT_Z = 7.3

/** Queue state is task data only; it never changes a shopper transform. */
export class CheckoutQueue {
  private entries: Entry[] = []
  private sequence = 0

  join(shopperId: string, preferredLane?: QueueLane): QueueReservation {
    const existing = this.entries.find(entry => entry.shopperId === shopperId)
    if (existing?.reservation) return existing.reservation
    const lane = preferredLane ?? this.shorterLane()
    const entry = existing ?? { shopperId, lane, order: this.sequence++ }
    entry.lane = lane
    if (!existing) this.entries.push(entry)
    this.reindex()
    return entry.reservation!
  }

  leave(shopperId: string): void {
    this.entries = this.entries.filter(entry => entry.shopperId !== shopperId)
    this.reindex()
  }

  get(shopperId: string): QueueReservation | undefined {
    return this.entries.find(entry => entry.shopperId === shopperId)?.reservation
  }

  ordered(): QueueReservation[] {
    return this.entries.slice().sort((a, b) => a.order - b.order).map(entry => entry.reservation!).filter(Boolean)
  }

  isFirst(shopperId: string): boolean {
    return this.ordered()[0]?.shopperId === shopperId
  }

  clear(): void { this.entries.length = 0 }

  private shorterLane(): QueueLane {
    const left = this.entries.filter(entry => entry.lane === -1).length
    const right = this.entries.length - left
    return left <= right ? -1 : 1
  }

  private reindex(): void {
    for (const lane of [-1, 1] as const) {
      const laneEntries = this.entries.filter(entry => entry.lane === lane).sort((a, b) => a.order - b.order)
      laneEntries.forEach((entry, slot) => {
        const x = lane * LANE_X
        entry.reservation = {
          shopperId: entry.shopperId,
          lane,
          slot,
          target: { x, y: 0, z: BASE_Z + slot * SPACING },
          checkout: { x, y: 0, z: CHECKOUT_Z },
        }
      })
    }
  }
}
