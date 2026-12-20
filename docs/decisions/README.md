# Architecture decision records

Short records of significant technical decisions: why they were made, what was rejected and when
to look at them again. Product decisions by the owner are in [PRODUCT.md](../../PRODUCT.md);
mandatory rules in [REQUIREMENTS.md](../../REQUIREMENTS.md); the overview in
[ARCHITECTURE.md](../../ARCHITECTURE.md).

| # | Decision | Status |
|---|---|---|
| [0001](0001-electron-views-and-account-partitions.md) | Electron; one `WebContentsView` per tab; one persistent partition per account | Accepted |
| [0002](0002-layered-modular-monolith.md) | Layered modular monolith with enforced boundaries | Accepted |
| [0003](0003-main-process-source-of-truth.md) | Main process is the single source of truth; typed, validated IPC contract; browser mock mode | Accepted |
| [0004](0004-sqlite-with-node-sqlite-and-drizzle.md) | SQLite via `node:sqlite`, Drizzle schema and migrations, own migration runner | Accepted (supersedes the JSON-file plan) |
| [0005](0005-portable-data-layout.md) | Portable data layout, single-instance lock per data folder, separate profiles, cookie encryption | Accepted |
| [0006](0006-global-adblock-ghostery-engine.md) | Global adblock with Ghostery's core engine, network requests only | Accepted (supersedes the adblocker-electron plan) |
| [0007](0007-native-views-above-ui.md) | Native page views above the UI: hidden (with a still picture) under menus, native tooltips, bars | Accepted |
| [0008](0008-default-user-agent.md) | Default Electron user agent, no identity masking | Accepted |
| [0009](0009-typescript-and-linting.md) | TypeScript 6, ESLint + typescript-eslint, Prettier, dependency-cruiser | Accepted |
| [0010](0010-test-strategy.md) | Test strategy: real app, local test site, synthetic data | Accepted |
| [0011](0011-portable-packaging.md) | electron-builder "dir" + own portable assembly + ZIP + Update.bat | Accepted |
| [0012](0012-notifications-and-manual-updates.md) | Restricted account notifications, native zoom persistence, manual verified updates and recoverable release tooling | Accepted |
| [0013](0013-mit-licence-and-third-party-notices.md) | MIT licence; third-party notices generated from the bundles | Accepted |
| [0014](0014-saved-passwords-and-protected-export.md) | Saved passwords per account, filled from the toolbar; protected export | Accepted |
| [0015](0015-tab-windows.md) | Tabs in their own windows: main window plus tab windows, window-aware commands and state | Accepted |

Several of these decisions were taken during autonomous builds; on 2026-12-19 the owner delegated
their acceptance for v1.0 (see [PRODUCT.md](../../PRODUCT.md)). New decisions follow the rules below.

## Rules

- One decision per file: `NNNN-short-title.md`, numbered in order, never renumbered.
- Status is one of **Proposed**, **Accepted** or **Superseded** (optionally with a note such as
  "pending owner review").
- An accepted record is not rewritten when the decision changes: write a new record, set the old
  one to *Superseded by NNNN*, and update the table above and [ARCHITECTURE.md](../../ARCHITECTURE.md).
- Small clarifications and corrected links are fine.
- Link the GitHub issues involved. Changing an accepted decision needs a demonstrated need and
  owner approval ([AGENTS.md](../../AGENTS.md)).

## Template

```markdown
# NNNN. Title in a few words

- **Status:** Proposed | Accepted | Superseded by NNNN
- **Date:** YYYY-MM-DD
- **Related:** issues, code paths

## Context
The problem, the forces and constraints (requirements, owner decisions, facts).

## Decision
What we do, specifically enough to check the code against it.

## Alternatives considered
| Option | Why not |
|---|---|

## Consequences
**Positive** — …
**Negative** — … (and how they are mitigated)

## Revisit when
Concrete triggers that would make us reconsider.
```

