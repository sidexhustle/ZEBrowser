# 0011. Packaging: electron-builder "dir" build, own portable assembly, ZIP and Update.bat — no installer, unsigned, hardened fuses

- **Status:** Accepted
- **Date:** 2026-12-19
- **Related:** [#57], [#58], [#61], [#62]; files: `electron-builder.yml`, `scripts/package.mjs`,
  `scripts/smoke-portable.mjs`, `scripts/build-portable.ps1`, `Build-Portable.bat`, `resources/portable/`

## Context

Requirements and owner decisions: portable (no installation, no administrator rights), personal
data next to the app and kept across updates, one documented command to build from a clean
checkout, no paid services, unsigned builds are acceptable, updates are manual (an in-app
"Check for updates" button is planned; the app never contacts the internet for updates by itself).

## Decision

- `npm run package`:
  1. `electron-vite build` bundles main process, preload and UI (no `node_modules` in the package);
  2. `electron-builder --win dir --x64` produces `dist\win-unpacked` (app in an asar archive, no
     native rebuilds, Electron fuses applied);
  3. `scripts/package.mjs` assembles `release\ZE Browser\` = `app\` (the unpacked app),
     `Start.bat`, `Update.bat`, `tools\update.ps1`, `README.txt`, `VERSION.txt`;
  4. Windows `tar.exe` creates `release\ZE-Browser-<version>-portable-win-x64.zip`;
  5. with `-- --smoke-test`, `scripts/smoke-portable.mjs` tests that ZIP.
- **`Build-Portable.bat`** (→ `scripts/build-portable.ps1`) is the one-click build: checks Node.js
  24+ and npm, `npm ci`, downloads the Electron runtime, runs formatting, lint, type check, unit,
  integration and end-to-end tests (`-Quick` skips the end-to-end tests), then packages and
  smoke-tests.
- **`Update.bat`** (→ `tools\update.ps1`): refuses while ZE Browser is running, extracts the new
  ZIP, checks it is a ZE Browser package, renames `app\` to `app.previous\`, moves the new `app\`
  in, copies the new scripts and text files, and replaces its own script last. On failure the
  previous `app\` is restored. `data\` is never touched.
- **Unsigned** (owner decision): Windows SmartScreen warns on first start.
- **Electron fuses** in the packaged app: `runAsNode` off, `NODE_OPTIONS` off, `--inspect`
  arguments off, cookie encryption on, app loaded only from the asar archive, no extra
  privileges for `file://`. Developer tools are disabled in packaged builds.

## Alternatives considered

| Option | Why not |
|---|---|
| electron-builder "portable" target (single self-extracting exe) | Extracts itself to a temporary folder at every start (slower) and makes "data next to the app" awkward. |
| NSIS or MSIX installer | Needs installation (MSIX also signing); not portable. |
| Squirrel / electron-updater automatic updates | Need an update feed and work best with signed builds; the owner wants manual updates. |
| Electron Forge with its ZIP maker | Comparable result; electron-builder keeps asar, fuses and the Windows target in one small configuration file. |

## Consequences

**Positive**

- Transparent folder structure; copy-the-folder portability; data survives updates; rollback
  through `app.previous\`.
- The packaged app contains no development tools, tests or sample data (REQUIREMENTS 5a).

**Negative**

- Updates are manual; Chromium security fixes reach users only when they update.
- SmartScreen warnings on first start (unsigned).
- `Update.bat` needs PowerShell (included in Windows 10 and 11) and does not stop a downgrade;
  an older version refuses data upgraded by a newer one (see [troubleshooting](../troubleshooting/README.md)).

## Revisit when

- The in-app "Check for updates" button is implemented ([#61]).
- Free code signing becomes available, or the owner wants an installer.

[#57]: https://github.com/sidexhustle/ZEBrowser/issues/57
[#58]: https://github.com/sidexhustle/ZEBrowser/issues/58
[#61]: https://github.com/sidexhustle/ZEBrowser/issues/61
[#62]: https://github.com/sidexhustle/ZEBrowser/issues/62

## Later changes

- **1.3.0 (#84):** `ZE Browser.ico` ships in `app\resources` and the app places it next to Start.bat
  (updaters of 1.0–1.2 refuse unknown files at the top of an update ZIP; 1.3.0's updater accepts
  and keeps it). Settings › General › *Create desktop shortcut* starts `app\ZE Browser.exe`
  directly. Start.bat stays the repair entry point after an interrupted update; Update.bat the
  manual fallback. An installer remains an owner decision (not portable).

