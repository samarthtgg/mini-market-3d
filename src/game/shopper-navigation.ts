import { Crowd, type CrowdAgent, init as initRecast } from '@recast-navigation/core'
import { generateTiledNavMesh } from '@recast-navigation/generators'
import type { NavMesh } from '@recast-navigation/core'

export type Vec3 = { x: number; y: number; z: number }
export type NavigationObstacle = { x: number; z: number; width: number; depth: number; yaw?: number }
export type CrowdAgentConfig = { radius: number; height: number; maxSpeed: number; maxAcceleration: number; separationWeight: number; userData?: unknown }
export type CrowdSnapshot = { position: Vec3; velocity: Vec3; desiredVelocity: Vec3; corners: Vec3[]; stuck: boolean; progress: number; hasTarget: boolean }

type ManagedAgent = {
  id: string
  agent: CrowdAgent
  config: CrowdAgentConfig
  target?: Vec3
  lastPosition: Vec3
  progressDistance: number
  noProgressTime: number
  lastTargetDistance: number
}

const clone = (v: Vec3): Vec3 => ({ x: v.x, y: v.y, z: v.z })
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z)

/**
 * Owns all Recast initialization, Detour queries, crowd agents, fixed stepping,
 * and authoritative shopper positions. Rendering code must consume snapshots;
 * it must not move agent roots directly.
 */
export class ShopperNavigation {
  private navMesh?: NavMesh
  private crowd?: Crowd
  private agents = new Map<string, ManagedAgent>()
  private initialized = false
  private initializing?: Promise<void>
  private lastError?: Error
  private accumulator = 0
  private obstacles: NavigationObstacle[] = []
  private readonly bounds = { minX: -14.1, maxX: 14.1, minZ: -14.2, maxZ: 15.1 }
  private readonly cellSize = .42
  private readonly fixedStep = 1 / 30

  initialize(): Promise<void> {
    if (this.initialized) return Promise.resolve()
    if (this.initializing) return this.initializing
    this.initializing = (async () => {
      try {
        await initRecast()
        this.rebuildNavMesh([])
        this.initialized = true
      } catch (error) {
        this.lastError = error instanceof Error ? error : new Error(String(error))
        throw new Error(`Customer navigation failed to initialize: ${this.lastError.message}`)
      }
    })()
    return this.initializing
  }

  get ready(): boolean { return this.initialized && !!this.crowd }
  get error(): Error | undefined { return this.lastError }
  get debugNavMesh(): NavMesh | undefined { return this.navMesh }

  setObstacles(obstacles: NavigationObstacle[]): void {
    this.obstacles = obstacles.map(obstacle => ({ ...obstacle }))
  }

  /** Rebuild only when fixture geometry changes; live agents are restored by position and target. */
  rebuildForFixtures(obstacles: NavigationObstacle[]): void {
    this.obstacles = obstacles.map(obstacle => ({ ...obstacle }))
    if (!this.initialized) return
    this.rebuildNavMesh(this.obstacles)
  }

  addAgent(id: string, position: Vec3, config: CrowdAgentConfig): boolean {
    if (!this.crowd || this.agents.has(id)) return false
    const agent = this.crowd.addAgent(position, {
      radius: config.radius,
      height: config.height,
      maxSpeed: config.maxSpeed,
      maxAcceleration: config.maxAcceleration,
      collisionQueryRange: Math.max(2.2, config.radius * 7),
      pathOptimizationRange: 1.6,
      separationWeight: config.separationWeight,
      obstacleAvoidanceType: 0,
      userData: config.userData,
    })
    this.agents.set(id, { id, agent, config, lastPosition: clone(position), progressDistance: 0, noProgressTime: 0, lastTargetDistance: Infinity })
    return true
  }

  removeAgent(id: string): void {
    const managed = this.agents.get(id)
    if (!managed) return
    this.crowd?.removeAgent(managed.agent)
    this.agents.delete(id)
  }

  setTarget(id: string, target: Vec3): boolean {
    const managed = this.agents.get(id)
    if (!managed) return false
    const requested = clone(target)
    const accepted = managed.agent.requestMoveTarget(requested)
    if (accepted) {
      managed.target = requested
      managed.lastTargetDistance = distance(managed.agent.position(), requested)
      managed.noProgressTime = 0
    }
    return accepted
  }

  clearTarget(id: string): void {
    const managed = this.agents.get(id)
    managed?.agent.resetMoveTarget()
    if (managed) managed.target = undefined
  }

  snapshot(id: string): CrowdSnapshot | undefined {
    const managed = this.agents.get(id)
    if (!managed) return undefined
    const rawPosition = managed.agent.position()
    const rawVelocity = managed.agent.velocity()
    const rawDesiredVelocity = managed.agent.desiredVelocityObstacleAdjusted()
    // The store floor is a flat Three.js plane at Y=0. Recast's rasterized
    // walkable surface can report a cell-center offset (currently Y=0.2), so
    // expose a grounded render snapshot while keeping Detour authoritative
    // for horizontal movement and collision avoidance.
    const position = { x: rawPosition.x, y: 0, z: rawPosition.z }
    const velocity = { x: rawVelocity.x, y: 0, z: rawVelocity.z }
    const desiredVelocity = { x: rawDesiredVelocity.x, y: 0, z: rawDesiredVelocity.z }
    return {
      position,
      velocity,
      desiredVelocity,
      corners: managed.agent.corners().map(corner => ({ x: corner.x, y: 0, z: corner.z })),
      stuck: managed.noProgressTime > 2.2,
      progress: managed.progressDistance,
      hasTarget: !!managed.target,
    }
  }

  update(elapsedSeconds: number): void {
    if (!this.crowd) return
    this.accumulator = Math.min(this.accumulator + Math.max(0, elapsedSeconds), .25)
    while (this.accumulator >= this.fixedStep) {
      this.crowd.update(this.fixedStep)
      this.accumulator -= this.fixedStep
      for (const managed of this.agents.values()) this.measureProgress(managed, this.fixedStep)
    }
  }

  private measureProgress(managed: ManagedAgent, dt: number): void {
    const position = managed.agent.position()
    const moved = distance(position, managed.lastPosition)
    managed.lastPosition = clone(position)
    if (!managed.target) return
    const targetDistance = distance(position, managed.target)
    if (targetDistance + .015 < managed.lastTargetDistance) {
      managed.progressDistance += Math.max(0, managed.lastTargetDistance - targetDistance)
      managed.noProgressTime = 0
    } else if (moved < .012) {
      managed.noProgressTime += dt
    }
    managed.lastTargetDistance = targetDistance
  }

  private rebuildNavMesh(obstacles: NavigationObstacle[]): void {
    const { positions, indices } = this.createWalkableGrid(obstacles)
    const result = generateTiledNavMesh(positions, indices, {
      bounds: [[this.bounds.minX, -2, this.bounds.minZ], [this.bounds.maxX, 2, this.bounds.maxZ]],
      cs: this.cellSize,
      ch: .2,
      tileSize: 16,
      walkableRadius: .18,
      walkableHeight: 1.8,
      walkableClimb: .4,
      maxEdgeLen: 12,
      maxSimplificationError: .8,
      minRegionArea: 2,
      mergeRegionArea: 8,
      detailSampleDist: 6,
      detailSampleMaxError: .5,
    })
    if (!result.success || !result.navMesh) throw new Error(`Navmesh generation failed: ${result.success ? 'empty mesh' : result.error}`)

    const old = [...this.agents.values()].map(managed => ({ id: managed.id, position: managed.agent.position(), config: managed.config, target: managed.target }))
    this.crowd?.destroy()
    this.navMesh?.destroy()
    this.navMesh = result.navMesh
    this.crowd = new Crowd(this.navMesh, { maxAgents: 32, maxAgentRadius: .32 })
    this.agents.clear()
    for (const saved of old) {
      if (!this.addAgent(saved.id, saved.position, saved.config)) continue
      if (saved.target) this.setTarget(saved.id, saved.target)
    }
  }

  private createWalkableGrid(obstacles: NavigationObstacle[]): { positions: number[]; indices: number[] } {
    const positions: number[] = []
    const indices: number[] = []
    const columns = Math.ceil((this.bounds.maxX - this.bounds.minX) / this.cellSize)
    const rows = Math.ceil((this.bounds.maxZ - this.bounds.minZ) / this.cellSize)
    const blocked = (x: number, z: number): boolean => obstacles.some(obstacle => {
      const yaw = obstacle.yaw ?? 0
      const c = Math.cos(yaw), s = Math.sin(yaw)
      const dx = x - obstacle.x, dz = z - obstacle.z
      const localX = dx * c + dz * s, localZ = -dx * s + dz * c
      return Math.abs(localX) <= obstacle.width / 2 + .24 && Math.abs(localZ) <= obstacle.depth / 2 + .24
    })
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const x0 = this.bounds.minX + column * this.cellSize, z0 = this.bounds.minZ + row * this.cellSize
      const x1 = Math.min(this.bounds.maxX, x0 + this.cellSize), z1 = Math.min(this.bounds.maxZ, z0 + this.cellSize)
      if (blocked((x0 + x1) / 2, (z0 + z1) / 2)) continue
      const base = positions.length / 3
      positions.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1)
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2)
    }
    return { positions, indices }
  }
}
