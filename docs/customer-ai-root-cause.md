# MINI MARKET 3D customer AI — root-cause report

**Date:** 2026-12-12  
**Branch:** `feature/customer-ai-recast-navmesh`  
**Repository:** `samarthtgg/mini-market-3d`  
**Implementation status:** Investigation complete; rebuild not started.

## Scope and current structure

The requested `src/game/shopper-steering.ts` and `src/game/queue.ts` modules do not exist. The shopper system is concentrated in `src/game/game.ts`; `src/game/customer-ai.ts` contains shopper profiles and product-choice scoring only. The current branch is clean apart from this report, and `main` has not been modified.

The current stack is Three.js `0.186.1`, `@types/three` `0.186.0`, Vite `8.3.1`, TypeScript `5.9.3`, Vitest `5.0.2`, and `@dimforge/rapier3d-compat` `0.21.0`.

## Shopper lifecycle trace

1. **Spawn and planning** — `Game.step()` decreases the spawn timer and calls `spawnShopper()` when the shop is open and the customer limit allows another shopper. `spawnShopper()` creates the visual hierarchy, chooses a `ShopperProfile` through `createShopperProfile()`, builds a shopping plan using `buildShoppingPlan()`, reserves product stock, chooses an approach point with `getFixtureApproachPoint()`, pushes a mutable `Shopper` record, and immediately calls `setShopperTarget()`.
2. **Navigation to a fixture** — `setShopperTarget()` calls `findShopperPath()`, which allocates and searches a 96×96 grid for each request, then smooths the resulting cells with `segmentClear()`. If the exact goal is not reached, it probes multiple candidate points around the goal and accepts the best partial alternative that appears reachable. The result is stored directly in `Shopper.path`.
3. **Movement and avoidance** — `updateShoppers()` selects the next waypoint, calls `chooseShopperVelocity()`, and directly writes `root.position` and `root.rotation`. `chooseShopperVelocity()` samples a few steering angles and fractions, predicts pairwise collisions from the other shoppers' current velocity fields, and may return zero or a reduced velocity. This is not a crowd simulation and does not own a stable agent state separate from rendering.
4. **Product interaction** — When a shopper is close enough to the target, `updateShoppers()` runs a browse timer and then `completeShoppingStop()`. The latter removes or returns a displayed product, updates stock and basket state, releases the reservation, and calls `setShopperTarget()` for the next fixture. If the planned item is unavailable or too expensive, it searches for an alternative fixture/product using the same approach-point and grid-path system.
5. **Checkout assignment** — `finishShoppingTrip()` chooses the shorter of two lanes, assigns a queue slot based on the current count, switches the phase to `queue`, and calls `refreshQueuePositions()`. `refreshQueuePositions()` sorts by the mutable slot number and repeatedly calls `setShopperTarget()` for lane coordinates. Queue positions therefore change the navigation target while all customers are still being steered by their own local velocity logic.
6. **Checkout and payment** — The first queued shopper is exposed through `activeCustomer`. Player scanning is handled by `scan()`, which moves basket meshes to the conveyor and advances payment state. A hired cashier uses the same `updateShoppers()` loop and settles a shopper when they are near the target. `settleCheckout()` marks the shopper settled, adds the bag, changes phase to `leave`, and calls `sendShopperToExit()`.
7. **Exit** — `sendShopperToExit()` concatenates three independent grid routes through hard-coded points `(0,10.2)`, `(0,12.2)`, and `(0,14.8)`, then adds the outside target. `updateShoppers()` continues direct position updates until `z > 14`, removes the shopper, disposes product meshes, and refreshes the queues.

## Root causes

### 1. No authoritative navigation or crowd model

`game.ts` owns route generation, local collision prediction, recovery, queue placement, and visual transforms. There is no navmesh, Detour corridor, crowd manager, agent radius, neighborhood query, or authoritative agent position. Every shopper writes its own transform. This makes avoidance decisions stale within the same update and permits two agents to choose mutually incompatible lateral moves.

### 2. Grid BFS is rebuilt per request and is not a continuous corridor

`findShopperPath()` allocates a 9,216-cell search structure and performs an eight-neighbor BFS for every target, queue refresh, recovery, or fixture change. The path is then aggressively smoothed using line-of-sight tests. The grid has no clearance field, polygon corridor, off-mesh interaction link, or continuous replanning policy. A goal that is technically near a fixture can therefore have a path endpoint that is not a valid interaction slot, especially after compact fixture placement.

The fallback logic in `setShopperTarget()` searches rings around the requested target. This can choose a nearby point rather than a true task slot, and the system then stores an empty path if the target is not reached. The same expensive search is repeated for every queue slot and every recovery attempt.

### 3. Direct steering can stop, oscillate, or reverse the effective route

`chooseShopperVelocity()` samples a small fixed set of directions based on a mutable `avoidanceSide`, current velocity, and pairwise predicted collision cost. It has no reciprocal velocity-obstacle solver, no lane reservation, and no crowd-level priority/flow model. A customer can repeatedly select zero velocity while the blocker also waits, or alternate between sides as the local scores change. Recovery then changes the path while the old movement state and progress measurements remain coupled to the previous waypoint.

The code tries to prevent reverse motion by rejecting low-alignment candidates, but this is only a local heuristic. It does not prevent the route target from moving behind the agent when queue slots are compacted, nor does it guarantee monotonic progress along a corridor.

### 4. Queue slots are not reserved interaction points

Queue slots are calculated from lane counts and mutable `queueSlot` values. `refreshQueuePositions()` can retarget every waiting shopper whenever someone leaves, but there is no slot reservation object, no queue ordering token, no approach corridor, and no separation between waiting space and checkout interaction space. As a result, customers can compete for the same transient route, overlap while targets move, or be considered ready from a raw distance check even if their approach direction is wrong.

### 5. Fixture geometry is reduced to axis-aligned obstacle boxes

`addPlacedFixture()` derives one axis-aligned obstacle record from the fixture dimensions and calls `repathShoppers()`. Rotated fixtures are represented by swapped width/depth only; the actual transform is not represented in navigation geometry. `segmentClear()` and `shopperSpotBlocked()` test padded axis-aligned rectangles, not the real mesh footprint or walkable clearance. Compact shelves/fridges therefore create narrow passages that can be accepted by placement logic but are not represented with robust agent-clearance geometry.

Moving or picking up a fixture mutates the obstacle array and immediately triggers per-shopper grid replanning. There is no dirty tile set, atomic navmesh update, or agent preservation while geometry changes. Saved fixtures are restored by rebuilding the same coarse obstacle representation.

### 6. Recovery is timer-driven and can abandon the task incorrectly

The system tracks `blockedTimer` and `progressTimer`, but recovery is still based on thresholds and path-length heuristics rather than a navigation agent's measured corridor progress. Recovery tries rings of points, fixture corners, crowd side steps, and finally a new target. After repeated failures, the code either abandons shopping or directly sets a leaving shopper's position to `(0,0,13.35)`, which is a teleport and violates the required behavior. Recovery reasons are not logged, so the cause of a failure cannot be diagnosed from a long simulation.

### 7. Variable-step simulation and render/update ownership are mixed

`Game.step(dt)` advances shopper simulation with the caller's `dt`; `render()` separately advances animation and camera state. Shopper movement, timers, queue transitions, mesh mutation, and customer removal all occur in the variable-step update. There is no fixed simulation accumulator or interpolation transform. On slower Android frames, larger `dt` values change collision probes, arrival clamping, timers, and recovery timing, which amplifies the stuck/overshoot behavior and produces avoidable allocations (`Vector3`, arrays, and candidate objects) inside the per-shopper loop.

### 8. No diagnostic surface

There is no developer-only view of walkable geometry, agent radii, path corridors, queue reservations, interaction slots, or progress/deadlock state. Existing tests verify seven queue target coordinates and that an empty path eventually receives a repair, but they do not exercise opposing traffic, narrow aisles, moved fixtures, unreachable interaction slots, player obstruction, long simulations, or production WASM loading.

## Recast/Detour compatibility investigation

The current registry candidate is the `@recast-navigation` family version **0.44.0**:

- `@recast-navigation/core@0.44.0` depends on `@recast-navigation/wasm@0.44.0`.
- `@recast-navigation/generators@0.44.0` depends on core and WASM.
- `@recast-navigation/three@0.44.0` depends on core and generators and declares broad compatible peers `three: 0.x.x` and `@types/three: 0.x.x`.
- The package metadata exposes ESM modules and TypeScript declarations; no incompatible engine constraint was reported by the registry.
- The WASM package exposes explicit `wasm` and `wasm-compat` entry points, so Vite production loading must be verified after installation and bundling rather than assumed from registry metadata.

**Decision:** the package family is a viable compatibility candidate for this Three.js/Vite/TypeScript stack, but compatibility is not yet proven. The next implementation phase may install the pinned `0.44.0` packages only after this report. It must validate TypeScript declarations, Vite dev/build resolution, browser WASM initialization, and a production preview smoke test before relying on the runtime. No Recast package has been installed yet.

## Required rebuild boundary

The implementation should separate:

- **Navmesh/world geometry:** real fixture dimensions, yaw-aware footprints, walkable bounds, entrance/exit portals, interaction-slot reservation geometry, and dirty tile updates.
- **Pathing:** Detour path queries/corridors and explicit task targets; no direct steering through obstacles.
- **Crowd:** one fixed-step crowd manager as the only owner of shopper positions, radii, speed, neighbor avoidance, and agent lifecycle.
- **Task/queue logic:** shopping stops, interaction slots, checkout reservation/order, payment transitions, and exit routing without modifying transforms.
- **Animation/presentation:** render interpolation from the crowd-owned simulation state; preserve the existing shopper visuals, personalities, inventory, saves, cameras, and mobile controls.

The rebuild must also provide deterministic progress/deadlock measurements, recovery reason logging without teleportation, a developer-only debug overlay, tile updates on fixture changes, and scenario/stress coverage before claiming the AI is fixed.

## Acceptance status before implementation

| Requirement | Status |
|---|---|
| Investigate before coding | **Implemented** — this report is written before the rebuild |
| Trace spawn through exit | **Implemented** — lifecycle traced above |
| Use Recast/Detour navmesh and crowd | **Pending** — candidate `0.44.0` identified; not installed |
| Separate navmesh/pathing/crowd/task/animation | **Pending** |
| Crowd manager solely owns positions | **Pending** |
| Real fixture geometry and tile updates | **Pending** |
| Reserved interaction and checkout slots | **Pending** |
| Separate safe entrance/exit routes | **Pending** |
| Real progress deadlock detection and recovery logging | **Pending** |
| No teleports | **Pending** — current fallback teleport must be removed |
| Fixed-step simulation and interpolation | **Pending** |
| Debug overlay | **Pending** |
| Required scenario and long-run tests | **Pending** |
| Install, typecheck, test, build | **Pending** |
