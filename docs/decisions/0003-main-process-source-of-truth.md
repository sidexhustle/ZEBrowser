# 0003. Main process is the single source of truth; the UI mirrors it over a typed, validated IPC contract

- **Status:** Accepted
- **Date:** 2026-12-19
- **Related:** [#5], [#47], [#66]; code: `src/core/ipc/contract.ts`, `src/infrastructure/ipc/`, `src/preload/index.ts`,
  `src/renderer/platform/`

## Context

Web pages, sessions, downloads and the database all live in the Electron main process; page
events (titles, loads, crashes, popups) arrive there. The UI runs in a sandboxed renderer without
Node.js. Two copies of the workspace state would drift apart, and every message channel between
the UI and the main process is a security boundary. The approved prototype UI must stay
reviewable without the desktop app.

## Decision

- **`WorkspaceService`** (main process, `src/modules/workspace/`) is the single source of truth for
  groups, accounts, settings, each account's tabs, the active account, lazy loading, sleeping and
  unread counts. It reaches pages only through the `BrowserEngine` port and receives page events
  through `EngineEvents`.
- **UI → main:** `window.ze.invoke(command, payload)` over one channel (`ze:command`). The command
  server accepts messages only from the main window's top frame on the app origin (`app://ui`;
  the Vite dev server origin during `npm run dev`), validates the payload with the command's zod
  schema, and replies `{ ok: true, value }` or `{ ok: false, message }`. Messages of
  `WorkspaceError` are meant for the user; other errors are logged and reported generically.
- **Main → UI:** the complete `AppState` on `ze:state`, coalesced to at most one message per 40 ms;
  groups, accounts and settings (which include avatar images) are only included when their
  revision changed. Keyboard shortcuts pressed inside pages arrive as intents on `ze:intent`;
  short messages on `ze:notice`. A (re)loading UI requests the full state with `state:get`.
- The UI applies a few selections locally at once (active account, active tab, collapsed group,
  settings) so one click feels instant; the next pushed state confirms them.
- The preload script exposes only `invoke`, `onState`, `onIntent` and `onNotice` — never Electron
  or Node.js objects. Websites have no preload script.
- **Mock mode:** when `window.ze` is absent (`src/renderer/platform/bridge.ts`), the same UI runs
  in an ordinary browser with synthetic accounts and simulated websites (`src/renderer/mocks/`).
  It serves UI review (`npm run dev:ui`) and UI tests (`npm run test:ui`) and never touches the
  desktop app's data.

## Alternatives considered

| Option | Why not |
|---|---|
| UI owns the state; main process only executes | Page events arrive in the main process; persistence and sleeping need the state there; two truths would diverge. |
| Many fine-grained channels, or exposing `ipcRenderer` to the UI | Larger attack surface and harder validation; exposing `ipcRenderer` is discouraged by Electron's security guidance. |
| Typed RPC library | An extra dependency; a schema map plus a small command server gives the same typing and validation. |
| State diffs instead of full pushes | More complex; full pushes are cheap at the current size (throttled, configuration only when changed). |

## Consequences

**Positive**

- Workspace rules live in one place and are unit-tested.
- The trust boundary is one channel with sender and schema checks (verified in `tests/security`).
- TypeScript requires a handler for every command (`CommandHandlers`) and matching payload types.

**Negative**

- Every action is an asynchronous round trip (mitigated by the local selection updates).
- Full-state pushes grow with the number of accounts and tabs.
- Mock mode duplicates some workspace behaviour for the browser (`mock-workspace-store.ts`) and is
  still included, inactive, in the desktop UI bundle ([#66]).

## Revisit when

- State pushes show up in performance measurements.
- Mock mode and the desktop behaviour drift apart.

[#5]: https://github.com/sidexhustle/ZEBrowser/issues/5
[#47]: https://github.com/sidexhustle/ZEBrowser/issues/47
[#66]: https://github.com/sidexhustle/ZEBrowser/issues/66
