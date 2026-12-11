export type QueueMember = {
  id: number
  lane: number
  queueSlot: number
  phase: 'shop' | 'queue' | 'leave'
}

/**
 * Returns true only for the first waiting customer in the requested lane.
 * The queue slot is authoritative; id is a deterministic tie-breaker if
 * corrupted state ever contains duplicate slot numbers.
 */
export const isQueueFront = (
  id: number,
  lane: number,
  members: readonly QueueMember[],
): boolean => {
  let front: QueueMember | undefined
  for (const member of members) {
    if (member.phase !== 'queue' || member.lane !== lane) continue
    if (
      !front ||
      member.queueSlot < front.queueSlot ||
      (member.queueSlot === front.queueSlot && member.id < front.id)
    ) {
      front = member
    }
  }
  return front?.id === id
}
