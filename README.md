# THE LAST ECHO

**Every place remembers. Every action leaves an echo. But some memories should never be awakened.**

An open-world 3D sci-fi action-adventure survival game built with **Three.js**, **React**, **TypeScript**, **Cannon-ES 3D Physics**, **Capacitor (Android)**, and **Electron (Windows)**, with an optional **Rust (`rust_core`)** simulation kernel.

---

## Downloads (Android APK & Windows EXE)

Pre-built installers for **Android** and **Windows** are automatically compiled and published to the [**GitHub Releases**](../../releases) page on every update:

| Platform | File | Notes |
| --- | --- | --- |
| **Android** | `TheLastEcho-v*-Android.apk` | Android 9+ · Hardware WebGL · Sensor Landscape + Touch Controls |
| **Windows (Installer)** | `TheLastEcho-v*-Windows-Setup.exe` | Standard 64-bit Windows installer with Desktop & Start Menu shortcuts |
| **Windows (Portable)** | `TheLastEcho-v*-Windows-Portable.exe` | Standalone 64-bit `.exe` — double-click to play with zero installation |
| **Checksums** | `SHA256SUMS.txt` | SHA-256 verification hashes for every release asset |

### Installing on Android
1. Download `TheLastEcho-v*-Android.apk` from the latest Release.
2. Open the `.apk` on your Android phone or tablet (enable *Install unknown apps* if prompted).
3. Launch **The Last Echo** in landscape mode.

### Running on Windows
1. Download either `TheLastEcho-v*-Windows-Setup.exe` (installer) or `TheLastEcho-v*-Windows-Portable.exe` (portable).
2. If Windows SmartScreen prompts for an unsigned indie build, choose **More info → Run anyway**.
3. Press **F11** at any time to toggle borderless fullscreen.

---

## Key Features

- **First-Person & Third-Person 3D Exploration (`V`)**: Seamlessly switch between over-the-shoulder 3rd-person and 1st-person viewmodel perspective across **Sector 07**, **Forgotten City**, **Broadcast Spire**, and the **Act 2 Echo Core Vault**.
- **Echo Memory Alteration System**: Trigger **Echo Vision (`Q`)** and **Echo Pulse (`C`)** to witness past timelines and permanently alter the present world—unlocking sealed blast doors, bridging collapsed paths, and rerouting city power.
- **Tactical Enemy AI & Stealth**: Distinct **Patrol**, **Investigate**, and **Aggressive** AI states driven by directional line-of-sight checks and an environmental sound event bus. Take cover behind structures, enter Shelter Safe Points, and lure enemies with decoys (`G`).
- **Balanced Melee & Ranged Combat**: Fight with the **Crowbar**, **Plasma Blade**, **Pulse Pistol**, and **Arc Rifle** featuring Heavy Attacks (`T`), Timed Block/Parry (`B`) that reflects energy projectiles, invulnerability frames, Combat Points, and Workbench upgrades for Damage, Range, and Durability.
- **Real-Time 3D Physics & Chunk Streaming**: Powered by `cannon-es` rigid-body physics and directional view-frustum chunk streaming (`WorldStreamer`) for smooth PC and mobile performance.
- **Cinematic Photo Mode (`O`)**: Freeze time and compose screenshots with Depth-of-Field sliders (Focus Distance, Aperture/Bokeh, Blur Intensity), Orbit & Free-Cam Fly movement, FOV, Dutch Roll, Exposure, 6 sci-fi color filters (`Original`, `Echo Cyan`, `Sector Noir`, `Solar Dusk`, `Cryo Chrome`, `Fracture`), composition grids, 2.39:1 cinema letterbox, and instant PNG export.
- **Dynamic Weather, Survival & 3 Branching Endings**: Manage health, stamina, echo energy, hunger, and body temperature through shifting fog and rain, track progress in the contextual Help & Story Journal (`H`), save across multiple slots, and reach 3 distinct endings.

---

## Controls

### Windows (Keyboard & Mouse — Fully Customizable via `Keys Edit`)

| Action | Default Key |
| --- | --- |
| Move / Sprint / Jump / Dash | `W A S D` / `Shift` / `Space` / `Alt` |
| Camera Perspective (1P / 3P) | `V` |
| Light Attack / Heavy Attack / Block & Parry | `F` or Left-Click / `T` / `B` |
| Interact / Pick Up / Alter Memory | `E` |
| Echo Vision / Echo Pulse | `Q` / `C` |
| Switch Weapon / Flashlight / Heal / Throw Decoy | `X` / `L` / `R` / `G` |
| Inventory, Crafting & Workbench | `Tab` |
| Cinematic Photo Mode | `O` |
| Help & Story Journal / Toggle Minimal HUD | `H` / `U` |
| Pause / Fullscreen (Desktop EXE) | `Esc` / `F11` |

### Android (Touch Controls)
- On-screen dual virtual joystick, camera drag look, and quick-action buttons for Attack, Heavy, Parry, Jump, Dash, Interact, Echo Vision, Photo Mode, and Inventory.

---

## Local Development

### Prerequisites
- **Node.js 22+** and **npm**

### Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### Run Tests, Type Check & Production Build
```bash
npm test
npm run lint
npm run build
```

### Build Windows EXE Locally
```bash
npm install --save-dev electron electron-builder
npm run windows:exe
```
Output installers are generated in `dist-electron/`.

### Sync Android Capacitor Project Locally
```bash
npm install --save-dev @capacitor/core @capacitor/cli @capacitor/android
npx cap add android   # first time only
npm run android:sync
```

---

## Automated Releases (GitHub Actions)

The workflow in `.github/workflows/auto-release.yml` runs automatically on:
- **Every push to `main` or `master`** (auto-tags as `v1.0.<run_number>`)
- **Every version tag** matching `v*` (for example, `git tag v1.2.0 && git push origin v1.2.0`)
- **Manual triggers** from the GitHub **Actions** tab (`Auto Release Android APK & Windows EXE → Run workflow`)

Each run automatically:
1. Executes all unit tests (`npm test`), TypeScript type-checking (`npm run lint`), and the Vite production build (`npm run build`).
2. Builds the **Android `.apk`** via Capacitor + Gradle on `ubuntu-latest`.
3. Builds both **Windows Setup `.exe`** and **Windows Portable `.exe`** via Electron Builder on `windows-latest`.
4. Publishes all files and `SHA256SUMS.txt` to **GitHub Releases** with auto-generated release notes.

### Optional: Signed Release APKs
By default, GitHub Actions produces an installable Android APK without extra setup. To publish Play Store–signed release APKs, add these repository secrets under **Settings → Secrets and variables → Actions**:

- `ANDROID_KEYSTORE_BASE64` — Base64-encoded `.jks` keystore file
- `ANDROID_KEYSTORE_PASSWORD` — Keystore password
- `ANDROID_KEY_ALIAS` — Key alias
- `ANDROID_KEY_PASSWORD` — Key password

---

## Project Structure

```text
├── .github/workflows/
│   └── auto-release.yml      # Automated CI/CD workflow for Android APK & Windows EXE releases
├── electron/
│   └── main.cjs              # Electron main process for standalone Windows EXE builds
├── electron-builder.yml      # Windows Setup (NSIS) & Portable EXE packaging configuration
├── capacitor.config.json     # Capacitor Android app configuration
├── rust_core/                # Rust simulation core crate
├── src/
│   ├── components/           # React HUD, Modals, Touch Controls & Cinematic Photo Mode UI
│   └── game/
│       ├── engine.ts         # Three.js 3D renderer, PBR world, physics & Photo Mode pipeline
│       ├── world.ts          # Sector 07, Forgotten City, Broadcast Spire & Act 2 Vault
│       ├── rules.ts          # Combat, crafting, upgrades, survival & story progression rules
│       └── systems/          # EnemyAI, MemoryAlteration, PhysicsWorld, WorldStreamer, Locomotion, PhotoMode
└── README.md
```
