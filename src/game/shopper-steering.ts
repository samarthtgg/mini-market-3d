import type { CrowdAgentConfig, CrowdSnapshot, ShopperNavigation, Vec3 as NavigationVec3 } from './shopper-navigation'

export type SteeringRecoveryReason = 'no-progress' | 'target-rejected' | 'navmesh-invalidated' | 'unreachable'
export type SteeringAgent = { id: string; position: NavigationVec3; target?: NavigationVec3; speed: number; radius: number; patience: number }
export type RecoveryEvent = { id: string; reason: SteeringRecoveryReason; at: NavigationVec3; progress: number }

/**
 * Task-facing steering facade. Detour/Crowd owns movement; this class only
 * submits targets, observes progress, and reports recoveries to task logic.
 */
export class ShopperSteering {
  private readonly agents = new Map<string, SteeringAgent>()
  private readonly recoveries: RecoveryEvent[] = []

  constructor(private readonly navigation: ShopperNavigation, private readonly onRecovery: (event: RecoveryEvent) => void = () => undefined) {}

  register(agent: SteeringAgent): boolean {
    const config: CrowdAgentConfig = {
      radius: agent.radius,
      height: 1.8,
      maxSpeed: agent.speed,
      maxAcceleration: Math.max(3, agent.speed * 4),
      separationWeight: Math.max(1.5, 3.2 - agent.radius),
      userData: agent.id,
    }
    const added = this.navigation.addAgent(agent.id, agent.position, config)
    if (added) this.agents.set(agent.id, { ...agent })
    return added
  }

  unregister(id: string): void {
    this.navigation.removeAgent(id)
    this.agents.delete(id)
  }

  setTarget(id: string, target: NavigationVec3): boolean {
    const agent = this.agents.get(id)
    if (!agent) return false
    const accepted = this.navigation.setTarget(id, target)
    if (!accepted) this.emitRecovery(id, 'target-rejected')
    else agent.target = { ...target }
    return accepted
  }

  update(dt: number): void {
    this.navigation.update(dt)
    for (const agent of this.agents.values()) {
      const snapshot = this.navigation.snapshot(agent.id)
      if (!snapshot || !snapshot.hasTarget) continue
      if (snapshot.stuck && snapshot.progress < .04) this.emitRecovery(agent.id, 'no-progress', snapshot)
    }
  }

  snapshot(id: string): CrowdSnapshot | undefined { return this.navigation.snapshot(id) }
  get recoveryLog(): readonly RecoveryEvent[] { return this.recoveries }

  private emitRecovery(id: string, reason: SteeringRecoveryReason, snapshot?: CrowdSnapshot): void {
    const agent = this.agents.get(id)
    if (!agent) return
    const event: RecoveryEvent = { id, reason, at: snapshot?.position ?? agent.position, progress: snapshot?.progress ?? 0 }
    const previous = this.recoveries[this.recoveries.length - 1]
    if (previous && previous.id === event.id && previous.reason === event.reason && Math.hypot(previous.at.x - event.at.x, previous.at.z - event.at.z) < .25) return
    this.recoveries.push(event)
    this.onRecovery(event)
  }
}
