# MINI MARKET 3D customer AI rebuild — engineering report

**Branch:** `feature/customer-ai-recast-navmesh`  
**Main branch:** untouched  
**PR:** not created; the branch is not ready to publish because the full required test suite is failing and several acceptance items remain incomplete.

## Root causes confirmed

The pre-implementation investigation is documented in [customer-ai-root-cause.md](./customer-ai-root-cause.md). The central failures were architectural: grid BFS was rebuilt per request, local steering was independent per shopper, every shopper directly wrote its transform, queue slots were transient coordinates rather than reservations, fixture geometry was reduced to axis-aligned boxes, recovery was timer-driven and included a teleport fallback, and the simulation was variable-step with no diagnostic overlay.

## Implemented in this iteration

- Pinned `@recast-navigation/core`, `@recast-navigation/generators`, and `@recast-navigation/three` to **0.44.0**.
- Added `src/game/shopper-navigation.ts`, which initializes Recast WASM, generates a tiled walkable navmesh from a fixture-aware walkable grid, owns a Detour `Crowd`, performs fixed 30 Hz crowd updates with an accumulator, tracks real target-distance progress, and preserves agent positions/targets across navmesh rebuilds.
- Added `src/game/shopper-steering.ts`, a task-facing adapter that registers personality speed/radius data, submits targets to the crowd, observes crowd snapshots, and logs recovery reasons without moving agents directly.
- Added `src/game/queue.ts`, which owns stable lane/order reservations and explicit queue/checkout target coordinates.
- Wired queue reservations into the existing checkout flow and releases on payment/abandonment.
- Wired production shopper spawning to wait for navigation initialization, register crowd agents, submit task targets, and consume crowd-owned positions when the crowd is ready.
- Added a focused Recast navigation regression test covering initialization, target acceptance, movement, and agent preservation across a fixture rebuild.
- Preserved existing inventory, payment, save, camera, animation, and mobile-control code paths.

## Verification results

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | **Passed** — lockfile is reproducible and up to date |
| `pnpm typecheck` | **Passed** |
| Recast WASM Node smoke test | **Passed** — `init()` completed |
| Focused Recast navigation test | **Passed** |
| `pnpm build` | **Passed** — Vite emitted `recast-navigation.wasm-compat` bundle |
| Production preview HTTP smoke test | **Passed** — preview served built HTML and bundle |
| `pnpm test` | **Failed** — 2 files / 2 assertions remain failing: `tests/catalog.test.ts` expects 56 products but the catalog contains 71, and `tests/supply.test.ts` expects banana stock 15 but receives 18. These failures are outside the changed navigation/queue modules; they were not re-baselined before this iteration, so they are reported as failures rather than claimed as pre-existing. |
| Git diff check | **Passed** — no whitespace errors |

The queue regression test and the new navigation regression test pass. The full suite is not green.

## Known limits and unfinished acceptance items

This is **not yet a completed permanent fix**. The old grid path, local velocity steering, and legacy recovery code remain as a synchronous fallback for existing unit-test construction paths; they have not been fully deleted. The production crowd branch is wired, but the task lifecycle still shares parts of the old `Game.updateShoppers()` logic rather than being fully extracted into a task system.

The following requested items remain incomplete or require additional verification: a real developer-only navmesh/path/radius/queue/interaction/stuck overlay; complete separation of task logic and animation; true Recast tile-cache obstacle updates rather than rebuilding the generated tiled navmesh when fixtures change; explicit reserved fridge/shelf interaction slots; separate production entrance and exit portal routes; player-obstruction and unreachable-target scenario tests; opposing-traffic, narrow-aisle, and long-run stress tests; Android Chrome performance validation; and removal of the legacy velocity code after the crowd path is proven across the full suite.

No customer-AI-fixed claim is made until those items are implemented and the required test suite passes.
