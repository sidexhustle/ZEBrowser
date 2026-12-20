# 0001. Electron with one WebContentsView per tab and one persistent partition per account

- **Status:** Accepted
- **Date:** 2026-12-19
- **Related:** [#5], [#9], [#25], [#33], [#40]; code: `src/infrastructure/browser/`

## Context

ZE Browser exists to keep many accounts of the *same* websites signed in at the same time and
to switch between them with exactly one click. That needs:

- isolation at browser-engine level: cookies, local storage, IndexedDB, cache and service
  workers of one account must never be visible to another;
- logins that survive restarts;
- switching without reloading pages (scroll position, drafts and media stay as they were);
- the website compatibility of a current Chromium browser on Windows, in a portable, free app.

The approved v0.1 UI prototype was built with React and TypeScript.

## Decision

- Build a Windows desktop app on **Electron** (Electron 45.8.2 with Chromium 156 at the time of
  writing).
- **One persistent session partition per account:** `persist:<accountId>` (account ids look like
  `acc-<uuid>`). Chromium stores it in `data\browser\Partitions\<accountId>`. `AccountSessions`
  opens a session on first use and applies every session setup exactly once (permissions,
  downloads, adblock), so all pages and popups of an account share one configured session.
- **One `WebContentsView` per tab**, added to the main window and positioned by the main process
  over the content area reported by the UI. Only the active tab of the active account is visible.
  Other loaded pages stay alive but hidden, so switching is instant and keeps page state.
- Pages are created lazily (when a tab is first shown) and closed when an account sleeps; the
  session itself stays on disk.
- New windows:
  - requests *with window features* (typically "Sign in with …") open as real popup windows (child
    windows of the main window) in the same session, so `window.opener` keeps working;
  - everything else (`target=_blank`, `window.open` without features, Ctrl+click, middle-click)
    becomes a tab of the same account. When Chromium provides the new page, it is adopted as-is,
    which preserves opener, POST data and window name.

## Alternatives considered

| Option | Why not |
|---|---|
| `<webview>` tag inside the UI | Electron recommends against it; its behaviour has changed between versions. |
| `BrowserView` | Deprecated by Electron in favour of `WebContentsView`. |
| One `BrowserWindow` per account | Not a one-click switch inside one window; window juggling is what the product replaces. |
| Chrome or Edge profiles | Separate windows and profile pickers, heavy per profile — the status quo the product replaces. |
| System WebView2 (Tauri or .NET host) | Smaller download and an engine updated by Windows, but a second host language and more native glue for sessions, popups and request filtering. |
| Chromium Embedded Framework or a Chromium fork | Large native code base, far beyond a personal project. |

## Consequences

**Positive**

- Chromium-level isolation per account; logins persist across restarts.
- Instant switching between awake accounts; page state is kept.
- Sign-in popups run in the right account and can talk to their opener.

**Negative**

- Every awake account costs memory → lazy loading and sleeping (see
  [ARCHITECTURE.md](../../ARCHITECTURE.md#main-data-flows) and [docs/benchmarks](../benchmarks/)).
- Native views are drawn above the HTML UI → [0007](0007-native-views-above-ui.md).
- The app ships its own Chromium: Chromium security fixes arrive only with a new ZE Browser
  version, and updating is manual → [0011](0011-portable-packaging.md).
- Electron's default user agent reveals Electron → [0008](0008-default-user-agent.md).
- Windows keeps an opened session's files locked, so deleting an account's login data completes
  at the next start ([discovered edge cases](../product/discovered-edge-cases.md)).

## Revisit when

- Electron deprecates or changes `WebContentsView` or session partitions.
- Memory with 30 accounts stays unacceptable despite sleeping ([#45]).
- A requirement appears that Electron cannot meet.

[#5]: https://github.com/sidexhustle/ZEBrowser/issues/5
[#9]: https://github.com/sidexhustle/ZEBrowser/issues/9
[#25]: https://github.com/sidexhustle/ZEBrowser/issues/25
[#33]: https://github.com/sidexhustle/ZEBrowser/issues/33
[#40]: https://github.com/sidexhustle/ZEBrowser/issues/40
[#45]: https://github.com/sidexhustle/ZEBrowser/issues/45
