export type ShopperSteeringAgent = {
  id: number
  x: number
  z: number
  vx: number
  vz: number
}

export type ShopperSteeringInput = {
  id: number
  x: number
  z: number
  desiredX: number
  desiredZ: number
  speed: number
  dt: number
  side: number
  agents: readonly ShopperSteeringAgent[]
  canMove: (x: number, z: number) => boolean
}

export type ShopperSteeringVelocity = { x: number; z: number }

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

/**
 * Selects a forward-moving velocity by predicting nearby shoppers' positions.
 * A stable side preference breaks ties so agents do not swap passing sides
 * every frame. Candidate velocities are never allowed to point backwards.
 */
export const chooseShopperSteeringVelocity = (
  input: ShopperSteeringInput,
): ShopperSteeringVelocity => {
  const desiredLength = Math.hypot(input.desiredX, input.desiredZ)
  if (desiredLength < 0.001 || input.speed <= 0) return { x: 0, z: 0 }

  const dx = input.desiredX / desiredLength
  const dz = input.desiredZ / desiredLength
  const horizon = clamp(input.dt * 8, 0.45, 0.9)
  const angles = [0, 0.28, -0.28, 0.55, -0.55, 0.82, -0.82, 1.08, -1.08]
  let best: ShopperSteeringVelocity = { x: 0, z: 0 }
  let bestScore = -Infinity
  let found = false

  for (const angle of angles) {
    const cosine = Math.cos(angle)
    const sine = Math.sin(angle)
    const vx = (dx * cosine - dz * sine) * input.speed
    const vz = (dx * sine + dz * cosine) * input.speed
    const forward = (vx * dx + vz * dz) / input.speed
    if (forward < 0.18) continue

    const step = input.speed * Math.min(input.dt, 0.08)
    if (!input.canMove(input.x + vx / input.speed * step, input.z + vz / input.speed * step)) continue

    let collisionCost = 0
    for (const other of input.agents) {
      if (other.id === input.id) continue
      const rx = other.x - input.x
      const rz = other.z - input.z
      const rvx = other.vx - vx
      const rvz = other.vz - vz
      const relativeSpeedSq = rvx * rvx + rvz * rvz
      const time = relativeSpeedSq > 0.0001
        ? clamp(-(rx * rvx + rz * rvz) / relativeSpeedSq, 0, horizon)
        : 0
      const separation = Math.hypot(rx + rvx * time, rz + rvz * time)
      const required = 0.88
      if (separation < required) {
        const priority = other.id < input.id ? 1.35 : 1
        const urgency = 1 + (horizon - time) / horizon
        collisionCost += (required - separation) ** 2 * 22 * priority * urgency
      }
    }

    const side = Math.sign(angle)
    const sideCost = side !== 0 && side !== Math.sign(input.side) ? 0.075 : 0
    const turnCost = (1 - forward) * 1.8
    const score = forward * 2.2 - turnCost - collisionCost - sideCost
    if (score > bestScore) {
      bestScore = score
      best = { x: vx, z: vz }
      found = true
    }
  }

  return found ? best : { x: 0, z: 0 }
}
