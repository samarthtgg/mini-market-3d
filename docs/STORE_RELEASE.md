# Market Day — Store Release Guide

Market Day is packaged for two stores from the same web build:

- **PC (Windows):** Electron desktop app with a Windows installer and a portable ZIP.
- **Android / Google Play:** Capacitor app with a signed APK (for testing) and a signed AAB (for Google Play).

Build output files are written to `release/` (not committed to git).

## Release files

| File | What it is |
| --- | --- |
| `release/Market-Day-1.0.3-win-x64-setup.exe` | Windows installer (x64, per user, no admin rights) |
| `release/Market-Day-1.0.3-win-x64-portable.zip` | Windows app folder, runs without installing |
| `release/Market-Day-1.0.3-android.aab` | Android App Bundle for Google Play |
| `release/Market-Day-1.0.3-android.apk` | Signed APK for testing on a phone (sideload) |

## PC desktop app

Source files: `electron/main.cjs` (window and `app://` file server), `electron-builder.yml`, `scripts/windows-installer.nsi`, `build/icon.png`, `build/icon.ico`.

Commands:

```sh
pnpm install --frozen-lockfile
pnpm build                      # web game -> dist/
pnpm desktop                    # run the desktop app locally
pnpm desktop:build              # Windows installer + portable exe (Windows, or Linux with Wine)
```

On Linux without Wine, build the app folder with electron-builder and compile the installer with the NSIS compiler:

```sh
pnpm exec electron-builder --win dir --x64
makensis scripts/windows-installer.nsi
```

The installer installs to `%LOCALAPPDATA%\Programs\Market Day`, adds Desktop and Start Menu shortcuts, registers an uninstall entry, and keeps saves in `%APPDATA%\Market Day` after uninstall.

The installer is **not code-signed**. Windows SmartScreen will show "Unknown publisher" until you sign it with a code-signing certificate (set `CSC_LINK` and `CSC_KEY_PASSWORD` for electron-builder). Sign before publishing on Steam, itch.io, Microsoft Store (MSIX), or a direct download page.

## Android app

Source files: `capacitor.config.ts`, `android/`, `assets/icon-*.png`, `assets/splash.png`, `scripts/app-icons.mjs`, `scripts/store-assets.mjs`.

Commands:

```sh
pnpm icons                      # regenerate icons, favicon and splash from the vector mark
pnpm icons:store                # regenerate store/play listing images
pnpm android:sync               # build web game and copy it into android/
pnpm android:aab                # signed release AAB (needs Android SDK + JDK 21)
pnpm android:apk                # signed release APK
```

App details:

- Package / application ID: `com.samarth.marketday`
- App name: Market Day
- Version: `1.0.3` (versionCode `4`) — edit `android/app/build.gradle` for each new upload
- SDK: compileSdk/targetSdk **36**, minSdk 26 (Android 8.0+)
- Screen: landscape, full-screen (system bars hidden), screen stays awake while playing
- Settings live in `android/variables.gradle`

### Signing key (keep it safe)

The release build is signed with an upload key generated for this project:

- Keystore: `android/keystore/marketday-release.jks`
- Passwords and alias: `android/keystore.properties`

Both files are in `.gitignore` and are **not** in git. Back up both files in two safe places. Every future update for the same Play listing must use this key (or the key registered with Play App Signing). If you lose it, you must ask Google to reset the upload key. Never share the keystore or its passwords.

When you create the first release in Play Console, keep **Play App Signing** enabled (Google holds the app signing key; your keystore is the upload key).

### Google Play Console checklist

1. Create the app: name "Market Day", language English, game, free.
2. Upload `Market-Day-1.0.3-android.aab` to **Internal testing** first, install on a phone from the test link, then promote to Production after testing.
3. Store listing: short description, full description, app icon (`store/play/icon-512.png`), feature graphic (`store/play/feature-graphic.png`), and at least 2 phone screenshots (`store/play/screenshots/`). Refresh screenshots from the current build if needed.
4. App content forms: privacy policy, content rating questionnaire, target audience, ads declaration (no ads), data safety (the game stores progress on the device; it has no accounts, ads or analytics), government apps (no), financial features (no).
5. Declare no access restrictions — the game has no login.
6. Add a privacy policy URL. The app stores game progress locally on the device only. If you add analytics or accounts later, update data safety in the same release.
7. Target API level: Play requires new apps and updates to target Android 16 (API 36) from 31 August 2026. This build targets API 36.

## Testing status

- Web build, TypeScript check and packaging were checked in the Linux build environment.
- The Android APK/AAB signature and manifest (package, version, target SDK 36) were verified with `apksigner`/`aapt2`/`jarsigner`.
- The Windows installer compiled with NSIS and its contents were verified with 7-Zip.
- The app was **not** launched on a real Windows PC or Android phone in this environment. Install it on your own devices and play a round before publishing.
