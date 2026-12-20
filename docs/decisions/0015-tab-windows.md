# 0015. Tabs in their own windows (main window plus tab windows)

- **Status:** Accepted — owner decision 2026-12-20 ([#86])
- **Date:** 2026-12-20
- **Related:** [#86]; OpenSpec `add-tab-windows`; extends [0001](0001-electron-views-and-account-partitions.md) and [0007](0007-native-views-above-ui.md)

## Context

The owner wants "a page on my second monitor and a page on my main monitor" and to use both at the
same time. Until 1.3 the app had exactly one window: `ViewEngine` showed one page (the active tab
of the active account) and every UI command and state push assumed the main window. Three options
were put to the owner: pop a tab out into its own window, a full second window with its own
sidebar, or split view across both monitors. He chose the pop-out, with the page returning to the
main window when its window closes, windows reopening where they were after a restart, and Back,
Forward, Reload and an address bar in the pop-out.

## Decision

- **Main window plus tab windows.** A tab window shows exactly one tab of one account. The tab stays
  in its account's tab list (`BrowserTab.detached`, never saved with the workspace);
  `WorkspaceService` never shows it in the main window as well. The main window keeps the sidebar
  and one-click switching.
- **Hosts in the engine.** `ViewEngine` treats every window that shows pages as a *host* with its
  own interface, page area, still picture, find session and full screen. A page moves between
  hosts by re-parenting its `WebContentsView` (verified with Electron 45: no reload, state kept,
  HTML full screen follows the new window, views survive their window closing).
- **Window-aware contract.** Command handlers receive the sender; commands about "the shown page"
  act on the sender's window, state is built per window, and intents and still pictures go to the
  window whose page produced them. A tab window's interface may only send `TAB_WINDOW_COMMANDS`,
  for its own tab, and receives only its own tab's state.
- **Window geometry** of open tab windows is kept in the `meta` key `tabWindows` (no migration) and
  restored before the start-up account is woken; positions whose title row is off every screen fall
  back to the default placement.
- **One quit path.** Closing the main window quits the app; every quit request runs the same
  shutdown once (window states and tab windows first, then the workspace and the cookie flush).

## Alternatives considered

| Option | Why not |
|---|---|
| Full second main window with its own sidebar | Every part of the single-window model (active account, toolbar, dialogs, settings, prompts) would need a window dimension — a large rewrite for a need the pop-out covers. |
| Split view stretched across both monitors | Windows handles a window spanning screens poorly (scaling, maximise, the gap); split view stays out of scope (PRODUCT). |
| Separate app instance per window | Two instances cannot share one data folder (single-instance lock, decision 0005). |
| Persist the detached flag in the tab tables | A database migration for window-only state; geometry already lives in `meta` like the main window's. |

## Consequences

- `ViewEngine`, the command server (sender context, `isAllowed`), `StatePublisher` (several targets)
  and the renderer (`TabWindowApp`, page target context) know about windows; new page commands
  must decide whether they act on the sender's window (see the extension guide).
- Accounts with a tab window are protected from automatic and bulk sleeping; start-up loads the
  pages of restored tab windows in addition to the start-up account's active tab.
- Security tests cover the tab window's command set, its scoped state and its hardening.

[#86]: https://github.com/sidexhustle/ZEBrowser/issues/86
