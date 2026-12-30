# Market Day: Supermarket 3D

A playable Three.js supermarket simulator set in a modern Indian neighbourhood market. Open the doors, serve shoppers, scan baskets, restock products, hire a cashier, and grow the store.

## Play online

[Play Market Day: Supermarket 3D](https://samarthtgg.github.io/mini-market-3d/)

The game is built and published from the `main` branch using GitHub Actions and GitHub Pages.

## Get the app

- **Windows PC:** run `release/Market-Day-1.0.6-win-x64-setup.exe` (installer), or unzip `release/Market-Day-1.0.6-win-x64-portable.zip` and run `Market Day.exe`.
- **Android:** install `release/Market-Day-1.0.6-android.apk` on a phone, or upload `release/Market-Day-1.0.6-android.aab` to Google Play Console.

Release files are built locally and are not stored in git. See [docs/STORE_RELEASE.md](docs/STORE_RELEASE.md) for build commands, signing details and the Google Play checklist.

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

Desktop and mobile packages:

```sh
pnpm desktop:build        # Windows installer and portable exe (electron-builder)
pnpm android:sync         # copy the web build into android/
pnpm android:aab          # signed Google Play bundle
pnpm android:apk          # signed APK for testing
```

## Project structure

- `src/game/` — supermarket scene, shoppers, movement, camera, inventory and economy.
- `src/engine/` and `src/ui/` — keyboard/gamepad input and touch controls.
- `src/main.ts` and `src/styles/` — game HUD, menus, management panel and layout.
- `assets/` — registered character and sharing media.
- `tests/` — gameplay, input, UI and runtime checks.
- `docs/supermarket-design.md` — expanded environment brief.

## Latest update

- People look more varied: new hairstyles (fringe, bob, braid), headbands, earrings, nose pins, necklaces, bangles and wrist watches, tinted glasses and caps worn backwards. Some people smile, some stay neutral. Town and city crowds now include children, teens and older people.
- Shoppers feel more alive: they hold the basket steady at the hip, bob and nod as they walk, and turn their head to look at you when you stand near. Angry or late customers shake their head in the queue, children skip along beside a parent, and a customer who just paid waves happily on the way out. Some shoppers carry a handbag.
- A whole town around the market, about 10 km square. Roads, houses, shops, trees, parked cars and walking people stream in as you move, and you can walk anywhere inside the town bounds.
- Realistic people built from one shared detailed human model. Collars, belts, hair, hands and layered clothes are included.
- Battery saver draws one pixel per screen pixel and swaps heavy shaded materials for simple lit ones, so phones and weak PCs stay smooth. Phones on Battery saver also draw at 60 fps. Balanced and Ultra keep the full material detail and sharpness.
- New fixtures: **Book Table** and **Bakery Table**, with 30 book products and bakery goods.
- Staff panel in Store management: rent a cashier, cleaner, stock clerk and security guard.
- Parking lot, CCTV and security, and the personal car.
- Cars and vans have clearer shapes, cabins, glass and spinning wheels.
- You cannot walk through trees, cars and other solid objects.
- The second-floor showroom stays visible from outside after you buy it, and the entrance has side glass.
- The supplier terminal on PC has search, category filters, supplier choice and the express van.

## License and credits

See the repository's license and dependency notices. Three.js is MIT-licensed; the bundled generated game assets are provided with this project.
