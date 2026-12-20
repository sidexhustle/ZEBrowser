# Stage A — Research findings

Purpose: extract what to adopt, adapt or avoid for a one-click multi-account browser.
Evidence levels: **[code]** verified in reference source, **[web]** public product
material, **[inferred]** reasoned but not verified in a running app.

## Sources

| Reference | Source (not a build/runtime dependency) | How it was used |
|---|---|---|
| Biscuit 2.2.15 (primary) | Locally installed copy and public website | Features, settings and dimensions observed for reference; nothing copied |
| Zen Browser | public source | CSS/JS of sidebar, toolbar, workspaces, compact mode |
| Sidebery | public source | Panels, tab states, settings structure |
| Min | public source | Single-row tab bar, controls, tasks, content blocking |
| Ferdium | public source | Service sidebar, badges, hibernation, workspaces, service form |
| shadcn/ui | public source | CLI 4.x setup, styles, components, tokens |
| Ghostery adblocker, Electron Fiddle | public source | Noted for the Electron phase only |


## Biscuit — primary functional reference

- **Model [code]:** Group → App (one website login = our "account") → child tabs. A group
  can *share* one login session or keep *separate logins per app* — the latter is how
  Biscuit supports several accounts of one site.
- **Sidebar [code]:** default 180 px, resizable 70–320 px, icon-only at ≤ 100 px;
  collapsible groups; rows = 18 px app icon + name; selected row gets a pill background;
  unselected rows are dimmed to 72 % opacity (lower contrast). Notification = green dot
  or number (setting).
- **Top area [code]:** per-app child-tab strip (13 px titles, 60–180 px tabs) plus a
  toolbar with 28 px buttons (back, forward, reload, home, address).
- **Features [code]:** app switcher overlay with search (↑↓ Enter Esc), Ctrl+number to jump
  to an app *or* a tab (configurable), pinned tab + home URL per app, per-app
  notifications and mute, global ad blocker (Ghostery), downloads, password manager,
  translation, split view, link preview, cloud sync.
- **Settings [code]:** searchable dialog with auto-save — General, Appearance (light/dark/
  auto, 6 theme colours), Notifications, Shortcuts, Downloads, Extensions (adblock),
  Import/Export, Sync, Site permissions, Advanced.
- **Backup pattern worth adopting [code]:** "Replace all groups, apps and settings with
  this JSON" confirmation that states the scope, warns that sessions of removed apps are
  deleted, and **automatically backs up the current configuration first**; a Backups list
  allows restoring. Exports never include cookies/passwords; a "for sharing" export omits
  names and URLs.
- **Weaknesses for our use [code/web]:** accounts of the same site look identical (same
  favicon; only name/group differ); no sleeping/hibernation management; adblock is
  global only; many features this user does not need.

## Zen Browser — visual reference

- Vertical tabs in the sidebar; "Essentials" pinned-site grid (≈ 4 tiles per row);
  content framed as a floating card with margin and radius; 38 px toolbar [code].
- Subtle translucent surfaces (`rgba(255,255,255,.095)` on dark), accent-tinted workspace
  theming [code]. This restraint is what makes it feel polished.
- **Avoid:** compact mode that hides the sidebar until hover, and workspace switching
  that hides other workspaces' tabs — both conflict with one-click switching [code].

## Sidebery — sidebar organisation

- Separate visual states per item: active, discarded (sleeping), audible/muted, unread,
  loading, pinned, plus a container-colour marker [code].
- Panel navigation shows counts and moves overflow into a popup; panels can be hidden
  when empty [code]. Settings are long but well sectioned [code].
- **Adopt:** colour marker per isolated session, distinct sleeping style, counts.
  **Avoid:** tree-style nesting of accounts and tabs in one list (positions would shift
  when switching).

## Min — minimalism and controls

- One 36 px row for navigation + tabs; tabs flex from 125 px; close buttons on hover;
  the address field is a hidden *edit mode* of the tab [code].
- Content blocking lives in a per-site menu without a visible blocked count [code].
- **Adopt:** compact single row (Option C). **Avoid:** hidden address editing and hidden
  protection state.

## Ferdium — multi-account management

- Icon-only sidebar (35–100 px) with names off by default; same recipe icon for every
  instance of a service [code] — the most likely cause of "hard to tell accounts apart"
  [inferred].
- Direct notifications as a count, indirect as a dot [code]; per-service hibernation and
  a "workspace" drawer that filters the sidebar — switching across workspaces needs three
  clicks [code].
- Service form: name, URL, custom icon (≤ 2 MiB), notifications, badges, mute,
  hibernation, proxy, user agent, isolated partition `persist:service-<id>` [code].
- **Adopt:** count vs dot semantics, isolated partition per account, per-account
  hibernation. **Avoid:** workspace filtering, icon-only identity, feature sprawl.

## shadcn/ui

- CLI 4.24 with Radix UI (unified `radix-ui` package), compact **"Mira"** style, OKLCH
  tokens, `.dark` class theme, components now import the tiny `cn` utility [code].
- Its `Sidebar` component targets web apps (fixed widths, cookie state, mobile sheet) →
  we build our own sidebar from primitives [code].

## Decisions applied to all design options

| Topic | Decision |
|---|---|
| Account identity | Personal avatar (photo or initials on the account colour) + small website badge + always-visible name. Initials are disambiguated within a group (e.g. "S1"/"S2"); a short distinguishing suffix stays visible when a long name is truncated. |
| One click | Every account in an expanded group is a single click target; no workspace selection, drawers or menus. Collapsed groups show aggregated unread counts (Option C even keeps one-click avatars when collapsed). |
| Indicators | Count = direct notifications, dot = activity, speaker = audio, crossed speaker = muted, moon + dimmed avatar = sleeping; never colour alone. |
| Sessions | Every account is its own isolated session (no shared-login option — YAGNI). |
| Adblock | Global switch in settings + per-account shield in the top area with blocked count. |
| Sidebar | Resizable with a remembered width; narrow widths turn into an avatar rail (A, C). |
| Mock content | Local synthetic pages marked "MOCK" in the address field and page header. |

## Requirement gaps and risks to resolve later

1. **Keyboard shortcuts:** Biscuit lets Ctrl+1…9 target accounts *or* tabs. Proposal:
   Ctrl+1…9 = tabs (browser convention), Alt+1…9 or a Ctrl+K switcher = accounts.
2. **Links to other sites:** open in the same account, another account, or the default
   browser? (Stage C will only simulate "open in new tab".)
3. **Settings saving:** Biscuit auto-saves; the brief asks for an "unsaved changes"
   state. Proposal: global settings auto-save; account editing uses Save/Cancel.
4. **Startup:** restore every account asleep except the last active one (fast start).
5. **Small screens:** 1366×768 at 125 % leaves ≈ 1093×566 CSS px; density decides how
   many accounts are reachable without scrolling (measured in the design document).
6. **Product name:** "ZE Browser" is used as a working name only.
