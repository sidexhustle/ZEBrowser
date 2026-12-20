# Extending ZE Browser

How to add functionality in the right place, so the app stays maintainable for years and for any
AI agent. Read [AGENTS.md](../../AGENTS.md) (workflow and long-term principles) and
[ARCHITECTURE.md](../../ARCHITECTURE.md) (layers and contracts) first. Every recipe ends with tests
and documentation; an OpenSpec change describes new behaviour before it is built.

## 1. Choose the layer

| The new code… | Goes to | Examples |
|---|---|---|
| is a pure rule or data shape (no I/O, no Electron) | `src/core/domain/` | ordering, address normalisation, backup format, popup bounds, camera/microphone rules |
| is part of the UI ↔ main contract | `src/core/ipc/` | command schemas, pushed state types, channel names |
| decides *what* the app does, platform-independently | `src/modules/<area>/` | `WorkspaceService`, sleep policy, unread counts, memory aggregation |
| talks to Electron, Chromium, files, SQLite or the network | `src/infrastructure/<area>/` | views and sessions, permissions, downloads, persistence, updates |
| wires services together, lifecycle, windows | `src/bootstrap/` | `main.ts` (composition root and command handlers) |
| is shown to the user | `src/renderer/features/<feature>/` | dialogs, settings sections, toolbar items |

`npm run lint` enforces the boundaries (`.dependency-cruiser.cjs`): `core` imports nothing else,
`modules` only `core`, the renderer never imports Electron or Node.js, and nothing is circular.

## 2. Recipes

### A UI command (user action handled by the main process)

1. `src/core/ipc/contract.ts`: add the zod schema to `commandSchemas` (bounded strings, `id` for
   ids); add a result type to `CommandResults` if it returns data.
2. Implement the behaviour in the owning service (`modules`) or adapter (`infrastructure`); throw
   `WorkspaceError` (or another user-facing error type) for problems the user should read.
3. `src/bootstrap/main.ts`: add the handler to `handlers` — TypeScript requires one for every command.
   Handlers get the sender (`context.sender`): a command about "the page shown here" (find, zoom,
   layout, full screen) must act on the sender's window, as `view:layout` does. Tab windows may only
   send `TAB_WINDOW_COMMANDS` (contract); add a command there only if a tab window needs it and it
   acts on that window's own tab (checked by `isAllowed`).
4. Renderer: call it through the workspace store (`src/renderer/state/workspace-types.ts`,
   `platform/desktop-workspace-store.ts`, and a simulated version in `mocks/mock-workspace-store.ts`)
   or directly with `bridge.invoke` for desktop-only features.
5. Tests: unit test of the rule; an end-to-end test in `tests/e2e` through the real UI; a security
   test when the payload contains addresses, paths or ids from untrusted sources.
6. Document it in the contract table of ARCHITECTURE.md.

### State pushed to the UI

- Small, frequently needed state: add a field to `AppState` (`contract.ts`), fill it in `stateFor`
  in `main.ts` — for the main window and, limited to its own tab, for tab windows — and mirror it in
  `src/renderer/platform/browser-state.ts`.
- Large or rare data (pictures, lists with previews): a separate channel in `channels.ts` plus a
  bridge subscription (`src/preload/index.ts`, `ZeBridge`), or a command that returns it on request
  (examples: `ze:snapshot`, `performance:memory`). Never push large data with every state change.

### An application setting

1. `AppSettings` and `DEFAULT_SETTINGS` in `src/core/domain/types.ts`; tolerant reading in
   `src/core/domain/settings.ts` (`normalizeSettings`).
2. Add the key to `settingsPatch` in `contract.ts`.
3. No migration is needed: settings are key/value rows. Never change the meaning of an existing key.
4. Backups include settings automatically; older backups without the key get the default.
5. React to it where needed with `service.onSettingsChanged` in `main.ts`.
6. Show it in a settings section (`src/renderer/features/settings/sections/`).

### A per-account option

1. `Account` in `types.ts`, `accountDraftSchema` in `contract.ts`, the account form
   (`src/renderer/features/accounts/AccountForm.tsx`, `account-draft.ts`).
2. Database: add the column in `src/infrastructure/persistence/schema.ts`, run
   `npm run db:generate -- --name <change>`, adapt `workspace-repository.ts`, and extend
   `tests/integration/database.test.ts` (upgrade from the previous released schema).
3. Backup format: extend `src/core/domain/backup.ts` with a default for files that lack the field;
   older released backups (`tests/fixtures/backups/`) must still import.

### Behaviour for every account session

Register a setup with `sessions.use((session, accountId) => …)` in `main.ts`; it runs once for every
account session when it is first opened (examples: permissions, downloads, adblock, notifications).
Keep per-account state keyed by account id; nothing may be shared between accounts.

### A new capability of web pages (engine)

1. Add the method to `BrowserEngine` in `src/modules/workspace/ports.ts`.
2. Implement it in `ViewEngine` (`src/infrastructure/browser/view-engine.ts`) and in the fake engine
   of `tests/unit/workspace-service.test.ts`.
3. Call it from `WorkspaceService`, never from the renderer directly.

### A settings section or dialog

- Settings sections live in `src/renderer/features/settings/sections/` and are registered in
  `SECTIONS` of `SettingsPage.tsx` (plus `SettingsSection` in `src/renderer/state/ui-store.ts`).
- Dialogs use the shadcn/ui primitives in `src/renderer/components/ui/` (Radix portals): the native
  page is hidden underneath automatically and replaced by a still picture. A custom overlay that is
  not a Radix portal must call `useOverlay()`.
- Every icon-only control needs a tooltip and an accessible name (REQUIREMENTS 23).
- Toolbar controls that act on "the page" use `usePageTarget()` (`src/renderer/state/page-target.ts`):
  in a tab window it is that window's tab, in the main window the active tab — so the same control
  works in both windows.

### Desktop-only code and the browser mock mode

`__ZE_DESKTOP__` is fixed at build time. Mock-only modules (synthetic accounts, simulated websites)
are loaded with `__ZE_DESKTOP__ ? null : (await import(...))` so they never reach the desktop bundle;
`scripts/check-desktop-bundle.mjs` fails packaging otherwise. Desktop-only UI may check `isDesktop`.

### Database changes

Follow [persistence.md](../architecture/persistence.md#changing-the-schema): edit `schema.ts`,
generate, review the SQL, never edit a released migration, and add `schema-vN.sql` to
`tests/fixtures/database/` when the schema is released.

### Security-sensitive changes

Anything that touches IPC, permissions, windows, navigation, downloads, updates or files from
websites needs a test in `tests/security`, an update of [SECURITY.md](../../SECURITY.md) and, for
larger changes, a review like [docs/security/review-2026-12-19.md](../security/review-2026-12-19.md).

## 3. Before you finish

- `npm run verify` (and `npm run verify:release` for packaging, updates or releases).
- OpenSpec change validated with `--strict`, archived when verified.
- ARCHITECTURE.md, CHANGELOG `[Unreleased]`, SECURITY.md where relevant, and the owner's wiki page
  when users notice the change ([AGENTS.md § 14](../../AGENTS.md#14-the-owners-wiki-page)).
