# Reference behaviours: adopted, adapted, rejected

Concrete behaviours seen in reference products (see [references.md](../references.md) for sources
and evidence levels) and what ZE Browser does with them. Owner decisions in
[PRODUCT.md](../../PRODUCT.md) and the rules in [REQUIREMENTS.md](../../REQUIREMENTS.md) take
precedence over any reference.

**Decision:** *Adopted* — taken over as is; *Adapted* — taken over with changes; *Rejected* — not
done; *Deferred* — possible later.

## Accounts and switching

| Behaviour | Source | Decision | Why |
|---|---|---|---|
| One click from a permanent sidebar to any account | Biscuit | **Adopted** | The core promise (REQUIREMENTS 7): no workspace, drawer or menu in between. |
| Account switcher overlay with search | Biscuit | **Adapted:** "Find account" filter at the top of the sidebar (Ctrl+K; Enter opens the first match) | The sidebar stays the single place; while a web page has focus Ctrl+K is left to the website, which often uses it. |
| A group shares one login session | Biscuit | **Rejected:** every account is isolated | One simple rule; no risk of mixing accounts. |
| Workspaces that filter the sidebar | Ferdium, Zen | **Rejected** | Accounts in another workspace are no longer one click away. |
| Icon-only rows (names off, same icon for every instance of a service) | Ferdium | **Rejected:** two-line rows with name, avatar or initials on the account colour, and a website badge | Accounts of the same website must be distinguishable without hovering (REQUIREMENTS 9). |
| Initials and names that tell similar accounts apart | — (own) | **Adopted:** initials made unique within a group ("S1", "S2"); a short distinguishing suffix stays visible when a long name is truncated | Six accounts of one website often have similar names. |
| Narrow icon rail | Biscuit, Zen | **Adapted:** resizable sidebar (64–420 px, remembered) that becomes an avatar rail below 150 px | Small screens keep one-click access. |
| Isolated persistent partition per service | Ferdium | **Adopted:** `persist:<accountId>` per account | Chromium-level isolation of cookies and storage. |
| Colour marker per isolated session | Sidebery | **Adopted:** account colour on the avatar and the highlight | Quick recognition at a glance. |

## Performance

| Behaviour | Source | Decision | Why |
|---|---|---|---|
| Hibernation of services / discarded tabs | Ferdium, Sidebery | **Adapted as "sleeping":** automatic after 15 minutes without use (configurable, or never), *Sleep now*, *Sleep all background accounts*, *Never sleep* per account; automatic sleeping skips accounts that play audio, use camera or microphone, download, or have a popup open; one click wakes the account and loads only its active tab | Low memory with many accounts without interrupting calls, downloads or sign-ins. |
| Restore every account asleep except the last active one | v0.1 research proposal | **Adopted** (lazy loading; start with the last or the first account) | Fast start with 30 accounts. |
| Distinct style for sleeping items | Sidebery | **Adopted:** moon icon and "Sleeping" in the account row | State visible without colour alone. |

## Notifications

| Behaviour | Source | Decision | Why |
|---|---|---|---|
| Count for direct notifications, dot for indirect activity | Ferdium | **Adopted** | Familiar meaning. |
| Badge style "dot or number" | Biscuit | **Adopted** (global setting), plus a notification setting per account and *Mark as read* | Less noise for busy accounts. |
| Unread counts from site-specific integrations | Ferdium (assumption) | **Adapted:** counts read from page titles such as "(3) Facebook" or "[12] Inbox" | Works for any website without site-specific code; websites that do not show counts in their title show none. |
| Mute per account, volume control | Biscuit, Ferdium | **Rejected** by the owner (2026-12-18): read-only "playing audio" indicator only | Owner decision. |

## Browsing

| Behaviour | Source | Decision | Why |
|---|---|---|---|
| Sign-in popups keep their opener | Chrome / Edge | **Adopted:** popups with window features open as popup windows in the same account session | "Sign in with …" flows need `window.opener` and the account's cookies. |
| New windows and `target=_blank` | Chrome / Edge (open a tab) | **Adapted:** always a tab of the *same account*, next to the opener | Everything a page opens stays in its account. |
| Move a tab to a new window | Edge "Move tab to new window", Chrome app windows | **Adapted:** one tab per window with a compact toolbar; closing it moves the page back; links that open tabs open them in the main window | Second-monitor use (#86) without a second sidebar; nothing reloads or signs out. |
| Links to other applications | Chrome / Edge (ask, can remember) | **Adapted:** confirmation every time, never remembered; known dangerous protocols always refused | Protocol handlers have been abused to run code (e.g. `ms-msdt:`, "Follina"). |
| Ctrl+1…9 jumps to an app *or* a tab (configurable) | Biscuit | **Adapted:** Ctrl+1…8 / Ctrl+9 = tabs (browser convention); Alt+1…9 = accounts in sidebar order; Alt+↑/↓ = previous/next account | Tab keys match Chrome/Edge; accounts stay one key away. Shortcuts are not configurable yet. |
| Single row for navigation and tabs | Min | **Adapted:** tab strip in the title-bar row plus a separate toolbar (approved layout "Workbench") | Keeps the address and the active account always visible. |
| Address editing hidden inside the tab | Min | **Rejected** | Users must always see where they are. |
| Compact mode that hides the sidebar until hover | Zen | **Rejected** | Conflicts with one-click switching and the always-visible active account. |
| Tree of accounts and tabs in one list | Sidebery | **Rejected:** tabs live in the tab strip of their account | Positions in the list would shift while switching. |
| Per-service user agent or proxy | Ferdium | **Rejected** | Not needed; no identity masking ([decision 0008](../decisions/0008-default-user-agent.md)). |

## Settings, backup and privacy

| Behaviour | Source | Decision | Why |
|---|---|---|---|
| Settings that save automatically | Biscuit | **Adapted:** application settings apply and save immediately; account editing uses Save/Cancel and warns about unsaved changes | Effortless preferences, no accidental account changes. |
| Searchable settings | Biscuit | **Deferred** | Few enough sections for now. |
| "Replace everything with this file", with an automatic backup of the current configuration | Biscuit | **Adopted:** validation, preview (accounts kept signed in, accounts removed with their logins), confirmation, safety copy in `data\backups`, one transaction | An import must never lose the current configuration silently. |
| Backups list inside the app | Biscuit | **Deferred:** copies are plain files in `data\backups` | Not needed for the first versions. |
| Export "for sharing" without names and addresses | Biscuit | **Rejected** | Personal use; no sharing scenario. |
| Global ad blocker | Biscuit | **Adopted:** one switch for all accounts and websites, blocked count on the toolbar shield | Owner decision: global only. |
| Per-site blocking controls | Min | **Rejected** | Owner decision: global only (REQUIREMENTS 17). |
| Saved passwords per account | Biscuit | **Accepted 2026-12-19** (owner request, decision 0014; fill from the toolbar, protected export) |
| Translation, split view, link preview, cloud sync | Biscuit | **Rejected** | Out of scope ([PRODUCT.md](../../PRODUCT.md)). |
