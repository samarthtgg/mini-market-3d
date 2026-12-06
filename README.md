# Market Day: Supermarket 3D

A playable Three.js supermarket simulator set in a modern Indian neighbourhood market. Open the doors, serve shoppers, scan baskets, restock products, hire a cashier, and grow the store.

## Play online

[Play Market Day: Supermarket 3D](https://samarthtgg.github.io/mini-market-3d/)

The game is built and published from the `main` branch using GitHub Actions and GitHub Pages.

## Features

- A 3D supermarket with produce and grocery displays, refrigerators, bakery and snack areas, two checkouts, and back-office management.
- Shoppers who enter, browse and queue with baskets.
- Checkout scanning that adds sales revenue to your cash balance.
- Stock orders, cashier hiring, store expansion, and a live inventory/economy HUD.
- First- and third-person camera modes, pause and settings controls.
- Touchscreen movement and interaction controls for mobile devices.

## Controls

**Keyboard and mouse:** `WASD` to move, mouse to look, `E` to interact or scan, `C` to switch camera, and `Esc` to pause. Use the on-screen **STORE** button for stock, staff and expansion; **CAMERA** switches the view.

**Touchscreen:** use the left-side joystick to move, drag to look, and tap **SCAN / USE** to interact. The in-game Store and Camera buttons are also available.

## Run locally

Requires Node.js and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite. For a production build and the checks used for this version:

```sh
pnpm build
pnpm typecheck
pnpm test
```

The generated GLB and sharing-image assets are included in this repository. The project uses Three.js, TypeScript, Vite and Vitest.

## Project structure

- `src/game/` — supermarket scene, shoppers, movement, camera, inventory and economy.
- `src/engine/` and `src/ui/` — keyboard/gamepad input and touch controls.
- `src/main.ts` and `src/styles/` — game HUD, menus, management panel and layout.
- `assets/` — registered character and sharing media.
- `tests/` — gameplay, input, UI and runtime checks.
- `docs/supermarket-design.md` — expanded environment brief.

## License and credits

See the repository's license and dependency notices. Three.js is MIT-licensed; the bundled generated game assets are provided with this project.
