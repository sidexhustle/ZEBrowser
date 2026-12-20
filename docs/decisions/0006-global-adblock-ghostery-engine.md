# 0006. Global adblock with Ghostery's core filter engine (network requests only), lists cached weekly

- **Status:** Accepted
- **Supersedes:** the earlier plan (ARCHITECTURE.md, 2026-12-18) to use `@ghostery/adblocker-electron`
- **Date:** 2026-12-19
- **Related:** [#48]; code: `src/infrastructure/adblock/adblock-service.ts`

## Context

Owner decision: ad blocking is **one global switch** for all accounts and websites — no
per-account, per-tab or per-site rules (REQUIREMENTS 17). Blocking must work in every account
session, must not break browsing when filter lists cannot be downloaded, and must need little
maintenance. Biscuit, the primary reference, also uses Ghostery's blocker.

`@ghostery/adblocker-electron` was planned first, but in a bundled multi-session app it fails:
its preload script path is resolved from `node_modules` when the module is imported (the bundled
app has no `node_modules`), and with cosmetic filtering it registers global IPC handlers once per
session, which fails as soon as a second account session is set up.

## Decision

- Use the core engine `FiltersEngine` from **`@ghostery/adblocker`** with Ghostery's
  "ads and tracking" list selection (EasyList, EasyPrivacy, Peter Lowe's list, uBlock Origin
  filters), downloaded from the Ghostery adblocker repository on `raw.githubusercontent.com`.
- **Network filtering only:** cosmetic and HTML filtering are off, no script is injected into pages,
  and the main page request is never blocked.
- Installed in every account session through `webRequest.onBeforeRequest` (http, https, ws, wss)
  as a session setup of `AccountSessions`; removed from all sessions when switched off.
- The engine is serialised to `data\adblock\engine-v<engine version>.bin` and refreshed when it is
  older than 7 days or when the user clicks *Update now*. If an update fails, browsing continues
  with the cached lists, or without blocking if none exist yet, and Settings explains why.
- The toolbar shield is the global switch and shows the number of requests blocked since start.

## Alternatives considered

| Option | Why not |
|---|---|
| `@ghostery/adblocker-electron` | Breaks in a bundled app and with more than one session (see Context). |
| A Chromium extension (e.g. uBlock Origin) | Electron's extension support is limited; more moving parts and update handling. |
| Own filter-list parser | Large maintenance effort for a solved problem. |
| Per-site or per-account rules | Rejected by the owner. |

## Consequences

**Positive**

- One switch, the same behaviour in every account, nothing injected into pages.
- Cached lists keep blocking offline; failures never block browsing.

**Negative**

- No cosmetic filtering: empty ad spaces and some first-party ads can remain.
- The only remedy for a site broken by a filter is the global switch (owner decision).
- Filter updates contact `raw.githubusercontent.com` (documented in [SECURITY.md](../../SECURITY.md)).

## Revisit when

- Cosmetic filtering becomes important and can be done safely for many sessions.
- The owner changes the global-only decision.

[#48]: https://github.com/sidexhustle/ZEBrowser/issues/48
