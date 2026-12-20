# 0010. Test strategy: layered suites against the real app, a local test site and synthetic data only

- **Status:** Accepted
- **Date:** 2026-12-19
- **Related:** [#6], [#7], [#45], [#47]; details: [docs/testing/README.md](../testing/README.md)

## Context

The owner cannot test every change by hand, and agents need fast, trustworthy feedback. The core
promises (isolated sessions, popups in the right account, sleeping, safe upgrades) depend on real
Chromium and Electron behaviour that mocks cannot prove. Real website accounts must never be used
in tests (REQUIREMENTS 30): it would risk the owner's accounts, be flaky and break websites' terms.

## Decision

| Suite | Tool | Proves |
|---|---|---|
| Unit (`npm run test`) | Vitest | Pure rules in `core` and the `WorkspaceService` with fakes of its ports |
| Integration (`npm run test:integration`) | Vitest | Real SQLite files: migrations, upgrade backups, failures, newer data, historical fixtures |
| End-to-end (`npm run test:e2e`) | Playwright `_electron` | The built desktop app with a disposable data folder against the local test site |
| Security (`tests/security`, part of `test:e2e`; `npm run test:security`) | Playwright `_electron` | Sandbox settings, local files, UI policy, IPC rejection, permissions, external protocols |
| UI (`npm run test:ui`) | Playwright with Microsoft Edge | The approved prototype behaviour in mock mode |
| Visual capture (`npm run capture:desktop`) | Playwright `_electron` | Screenshots of the real app for human review |
| Portable smoke test (`npm run package -- --smoke-test`) | Node.js script | The real ZIP in a path with spaces and non-ASCII characters: data location, single instance, clean exit |
| Performance (`npm run test:performance`) | Playwright `_electron` | Start-up, switching, sleeping and memory with 30 synthetic accounts → `docs/benchmarks/` |

Rules:

- **Synthetic data only.** Websites are played by the local test site (`tests/test-site/server.ts`),
  which shows the signed-in user through a cookie, localStorage and IndexedDB, and provides pages
  for links and popups, downloads, uploads, notifications, audio, full screen, ads, slow and heavy
  pages, and titles with unread counts.
- Tests drive the real app. Fakes are used only at port boundaries (`BrowserEngine`,
  `WorkspaceRepository`), never for the code under test.
- Every bug fix gets a regression test; tests are never weakened or deleted to make them pass.
- Test-only switches are explicit environment variables honoured only with `ZE_TEST=1`
  (`ZE_ADBLOCK_LISTS`, `ZE_DOWNLOADS_DIR`); each test uses its own data folder (`ZE_DATA_DIR`).
- Keys inside web pages are sent with `webContents.sendInputEvent`: Playwright's keyboard bypasses
  Electron's `before-input-event`, so app shortcuts would not see it.
- `npm run verify` runs formatting, lint, type check, unit, integration, end-to-end and UI tests;
  `npm run verify:release` adds the portable package and smoke test. CI runs the same on a
  Windows runner ([.github/workflows/ci.yml](../../.github/workflows/ci.yml)).

## Alternatives considered

| Option | Why not |
|---|---|
| Spectron | Deprecated. |
| WebdriverIO with an Electron service | Workable, but Playwright is already used for the UI tests and handles every `WebContentsView` as a page. |
| Mocking Electron in unit tests | Proves little about sessions, popups or views. |
| Tests against real websites | Forbidden (accounts, flakiness, terms of use). |

## Consequences

**Positive**

- The main promises are verified in the real application on every `verify`.
- Data compatibility is protected by fixtures of every released format.

**Negative**

- End-to-end tests are slower (serial, one app per test) and need Windows.
- Some behaviour is hard to automate: Windows notifications and SmartScreen.
- Performance numbers depend on the machine; compare runs on the same computer only.

## Revisit when

- End-to-end time becomes a bottleneck (parallel workers with separate data folders).
- A behaviour can only be checked manually for longer than one release.

[#6]: https://github.com/sidexhustle/ZEBrowser/issues/6
[#7]: https://github.com/sidexhustle/ZEBrowser/issues/7
[#45]: https://github.com/sidexhustle/ZEBrowser/issues/45
[#47]: https://github.com/sidexhustle/ZEBrowser/issues/47
