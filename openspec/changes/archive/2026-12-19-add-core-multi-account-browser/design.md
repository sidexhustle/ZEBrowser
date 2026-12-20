# Design

The architecture is documented permanently in [ARCHITECTURE.md](../../../ARCHITECTURE.md) and the
decision records in [docs/decisions](../../../docs/decisions/). Summary of the choices made for this change:

- Main process is the single source of truth (`WorkspaceService`); the UI mirrors its state through
  a typed, validated IPC contract. Pages are Electron `WebContentsView`s, one per tab, in a
  persistent partition per account.
- Lazy loading: only the active tab of the active account gets a page at start; other tabs and
  accounts load when shown. Sleeping closes an account's pages; protected when audio, camera or
  microphone, downloads or popups are active.
- Storage: SQLite (built-in `node:sqlite`) with Drizzle schema and migrations, backup before upgrade,
  transactional saves; portable data folder next to the program files.
- Global adblock with Ghostery's filter engine (network requests), lists cached weekly.
- Native page views are drawn above the UI: menus and dialogs hide the page, tooltips are native,
  prompt/find/notice bars shrink the page area.
- Security: sandboxed pages without Node.js, app UI on `app://ui` with CSP, IPC sender and payload
  validation, deny-by-default permissions, external links confirmed, dangerous protocols refused,
  hardened Electron fuses.
