# 0002. Layered modular monolith with enforced boundaries

- **Status:** Accepted
- **Date:** 2026-12-19
- **Related:** [#4], [#5], [#8]; files: `.dependency-cruiser.cjs`, `eslint.config.js`, `tsconfig.*.json`

## Context

The owner defined the repository structure (`src/core`, `modules`, `infrastructure`, `renderer`,
`preload`, `bootstrap`; tests by kind). Several people and AI agents change the code. Electron
apps easily mix UI, Node.js and business logic, which makes them hard to test and weakens the
security boundary between the sandboxed UI and the main process.

## Decision

One application (a modular monolith) organised in layers:

| Layer | Contains | May depend on |
|---|---|---|
| `src/core` | Domain types and pure rules, IPC contract (zod schemas), keyboard shortcuts | Nothing else: no Electron, Node.js built-ins, React or other layers |
| `src/modules` | Application logic: `WorkspaceService`, sleep policy, unread counts; ports | `core` only: no Electron, Node.js built-ins, React or adblock library |
| `src/infrastructure` | Adapters: Electron views, sessions, permissions, downloads; SQLite; files; adblock; logging; IPC server | `core`, `modules`, Electron, Node.js, libraries — not `bootstrap`, `preload`, `renderer` |
| `src/bootstrap` | Composition root (`main.ts`), lifecycle, main window, `app://` protocol | The layers it wires |
| `src/preload` | The `window.ze` bridge | `core` (and Electron's `contextBridge`/`ipcRenderer`) |
| `src/renderer` | React UI | `core` and UI libraries — no Electron, Node.js built-ins or other layers |

Also: no circular dependencies anywhere, and `src` never imports from `tests`.

Enforcement:

- `.dependency-cruiser.cjs` rules, run by `npm run lint` (and therefore `npm run verify` and CI);
- ESLint `no-restricted-imports` blocks `electron` and `node:*` in the renderer;
- separate TypeScript projects: `tsconfig.node.json` (no DOM) and `tsconfig.web.json` (no Node.js
  types) — the UI cannot even type-check Node.js code;
- path aliases `@core`, `@modules`, `@infra` and `@` (renderer) keep imports readable.

## Alternatives considered

| Option | Why not |
|---|---|
| Folders per process only (main / preload / renderer) | Business logic ends up inside Electron code and needs Electron to be tested. |
| Monorepo with one package per layer | Stronger boundaries, but build and versioning overhead for a single app; dependency-cruiser gives the same guarantees inside one package. |
| Dependency-injection container | Not needed: one composition root wires about ten services explicitly. |
| Boundaries by convention only | Drift is likely with several contributors and agents; automated checks catch it on every run. |

## Consequences

**Positive**

- Workspace rules are unit-tested with fakes in milliseconds, without Electron.
- New code has an obvious place; reviewers can rely on the rules.
- The UI cannot reach Electron or Node.js, not even by accident (also enforced at runtime by the sandbox).

**Negative**

- Ports add indirection; a feature often touches contract, service, adapter and UI.
- `src/bootstrap/main.ts` grows with every service; split it when it becomes hard to read.
- New layers or library types require a deliberate rule change.

## Revisit when

- The composition root becomes hard to follow.
- A second platform target or a plugin system is planned.

[#4]: https://github.com/sidexhustle/ZEBrowser/issues/4
[#5]: https://github.com/sidexhustle/ZEBrowser/issues/5
[#8]: https://github.com/sidexhustle/ZEBrowser/issues/8
