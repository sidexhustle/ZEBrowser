# Design

## Model

- A **tab window** shows exactly one tab of one account. The tab remains part of its account's tabs
  (`BrowserTab.detached = true` in the pushed state); `WorkspaceService` owns that flag and never
  shows a detached tab in the main window. The flag is not part of the saved workspace.
- **Hosts.** `ViewEngine` generalises its single window into hosts: the main window (shows the
  active tab of the active account) and one host per tab window (shows its tab). Each host has its
  own UI web contents, page area, overlay/still-picture state, find session, HTML full screen and
  window full screen. Commands that concern "the shown page" (`view:layout`, `view:focusPage`,
  `find:*`, `zoom:change`, `window:toggleFullscreen`) act on the **sender's** window; keyboard
  intents and still pictures are sent to the window whose page produced them.
- **Moving a page** removes its `WebContentsView` from one window's content view and adds it to the
  other's (verified with Electron 45: page state is kept, nothing reloads, HTML full screen follows
  the new window, and closing a window does not destroy views inside it).

## Lifecycle

- *Move to new window* (`tab:openWindow`): the service makes sure this tab has a page (waking a
  sleeping account for this tab only), asks the engine to open the window and only then marks the
  tab detached (nothing changes if opening fails); if the moved tab was the account's active tab,
  the nearest tab that is not detached becomes active. At most 50 tab windows. The bootstrap factory
  creates a frameless window with Windows caption buttons (like the main window) that loads the
  app's UI with `?window=tab&tab=<id>`.
- *User closes the tab window* (X, Alt+F4, Ctrl+W → `window:close`, which the main process turns
  into the same `close`; a `window.close()` from the interface would skip `close` and destroy the
  window's popups first — code review 2026-12-20): in the window's `close`
  event the engine moves the page back into the main window (hidden) and reports
  `tabWindowClosed`; the service clears the flag; the main window shows it if it is the active tab
  of the active account. No account switch.
- *Move back to main window* (`tab:returnToMainWindow`): page back, window closed by the app, the
  account and tab are selected and the main window comes to the front.
- *App-initiated closes* (tab closed, account asleep/deleted/removed by an import, page closed
  itself) close the window without returning the page. A closing window is removed from the
  registry at once, so commands still queued from its interface are refused; registry entries are
  only deleted if they still refer to the same window. Returned tabs count as just used (no
  immediate automatic sleep).
- Sign-in popups remember the tab that opened them (also through nested popups): they open over
  that tab's window, move with the tab, and their questions are shown in that tab's window.
- *Quit* is one coordinator (`running → stopping → stopped`): closing the main window, the update
  restart and any other `app.quit()` all run the same shutdown once; further quit requests during
  it are ignored, so a second `app.quit()` (for example when the last tab window closes) cannot cut
  the cookie flush short. Shutdown captures the window states and tab windows first, hides the
  windows, stops returning pages, lets pages and popups close without an unload veto, then saves
  the workspace and flushes as before. Windows session end saves the tab windows synchronously.

## Placement and persistence

- `meta` key `tabWindows`: `{ windows: [{ tabId, accountId, x, y, width, height, maximized }] }`
  (≤ 50), saved 500 ms after a tab window opens, moves, resizes, (un)maximizes or closes, and at quit
  and Windows session end. Read tolerantly (invalid entries ignored); older versions ignore the key.
- Restore runs after the main UI loaded and before `WorkspaceService.start()`, in one batch:
  entries whose tab still belongs to the same account reopen without taking focus. Saved bounds are
  used when the window's title row (top 40 px) lies inside a connected screen's work area over at
  least 120 px, so the window can be grabbed; otherwise the default placement is used. Sizes are
  restored with the main window's fractional-scaling correction.
- Default placement of a new tab window: 70 % × 80 % of the main window (at least 480 × 360),
  offset by 40 px per open tab window, inside the main window's screen.

## Interface

- The renderer entry renders `TabWindowApp` for `?window=tab&tab=<id>`. Toolbar controls use a
  *page target* (React context): the tab window's tab, or — in the main window — the active tab of
  the active account, so `NavButtons`, `AddressField`, `LoginButton`, `FindBar`, `PromptBar` and the
  page area are reused unchanged in behaviour for the main window.
- Prompts carry the `tabId` of the page that asked. The main window's prompt bar shows the active
  account's prompts except those of detached tabs; a tab window shows the prompts of its tab.
- Tab window shortcuts: Ctrl+L, F5/Ctrl+R, Alt+←/→, Alt+Home, Ctrl+F, Ctrl+Plus/Minus/0, F11 and
  Ctrl+W (close the window = move back). Account and tab shortcuts of the main window do nothing in
  a tab window.
- Links from a tab window's page that open a new tab open it in the main window; a foreground tab
  selects that account and tab there and brings the main window to the front. Popups (sign-in
  windows) open over the tab window.

## Security

- The command server passes the sender to handlers. Trusted senders: the main window's UI and the
  UI of an open tab window (main frame, app origin), identified by the registered web contents —
  never by the URL. Tab windows may send only `TAB_WINDOW_COMMANDS` (contract), and a command naming
  a tab or a prompt must name their own tab. Showing a saved password (`logins:reveal`) is not
  available in tab windows.
- A tab window receives a state limited to its own account and tab (its account and the names and
  pictures of that group's accounts for the avatar letters, its tab, its prompts, the saved logins
  of its account); downloads, permissions and other accounts' tabs are not sent.
- Tab window UIs get the same hardening as the main UI (sandbox, context isolation, no navigation,
  no new windows, no `<webview>`). Pages keep their account session; nothing is shared between
  accounts.
- Saved passwords are filled (or saved from the page) only into the page shown in the window
  whose toolbar was used: the active tab of the active account for the main window (never a tab
  that is in its own window), the window's own tab for a tab window.

## Alternatives considered

- Full second window with sidebar (larger rewrite of the single-window model; owner chose the
  pop-out). Split view across monitors (Windows handles a window spanning screens poorly).
- Persisting the detached flag in the workspace tables (a migration for window-only state); the
  `meta` key keeps window geometry next to the main window's.
