# Design

## Context

- Each account is a separate Chromium session; bookmarks belong to none of them (proposal: Why).
- Write-through stores (`PermissionStore`, `LoginStore`) keep data in memory and write every change
  in one SQLite transaction. `WorkspaceService` saves groups, accounts and tabs ~400 ms after a
  change; bookmarks change rarely and need not share that path.
- `StatePublisher` pushes `AppState` to each window at most every 40 ms and includes the
  configuration only when its revision changed for that window.
- Tab windows may only send `TAB_WINDOW_COMMANDS`, naming their own tab.
- REQUIREMENTS 14: the app itself contacts no websites, so it cannot download icons for bookmarks.
- Chrome's bookmark files (research of Chromium 159, `bookmark_html_writer.cc`,
  `content_bookmark_parser_utils.cc`, `bookmarks_file_importer.cc`, `profile_writer.cc`): a
  `NETSCAPE-Bookmark-file-1` header, the bar folder marked `PERSONAL_TOOLBAR_FOLDER="true"`,
  Unix-second dates, uppercase tags one per line; the reader decodes `&lt; &gt; &amp; &quot; &#39;`
  in titles **and** `HREF`; imports follow three placement rules (spec: Import bookmarks).

## Goals / Non-Goals

**Goals:** one shared bookmark tree with bounded size; Chrome-identical export and a tolerant
import; the page target resolved in the main process; no change to configuration backups.

**Non-Goals:** drag and drop; icons fetched by the app; bookmarks in configuration backups;
reading other browsers' profile folders.

## Decisions

1. **Model** (`src/core/domain/bookmarks.ts`): `BookmarkNode { id, parentId (null = bar), kind
   'link'|'folder', title, url?, icon?, addedAt }`; array order within a parent is the display
   order. Pure rules: limits (10,000 nodes, 32 levels, titles ≤ 300 characters on one line,
   addresses ≤ 2,048), `bookmarkUrl` (absolute http/https, accepted by `normalizeUrl` so a click
   can open it, no user name or password), tree helpers (children, subtree, depth, cycle check,
   folder choices, find by URL), move with "final index after removal" semantics.
2. **Icons**: PNG data URLs only, ≤ 4 KB, at most 64×64 pixels (checked in the PNG header so a
   tiny file cannot decode to a huge image), at most 2 MB of icons in total (further icons are
   left out). Sources: the tab's favicon, downscaled to a 32×32 PNG in the UI (canvas) and checked
   again in the main process; `ICON` attributes of imported files. *Alternatives:* no icons
   (simplest, but the bar would not look like Chrome's); icons on demand through a protocol or
   command (bounded state, but a new security surface) — kept for later if needed.
3. **Storage**: table `bookmarks` (migration `0002_bookmarks`, schema 3; `parent_id` references
   `bookmarks(id)` with `ON DELETE CASCADE`; index on `parent_id, position`). `BookmarkStore`
   loads ordered by parent, position, id; every change computes the new list with the pure rules,
   writes the affected rows (and the positions of the affected sibling lists) in **one**
   transaction — parents before children, inserts in chunks below SQLite's variable limit — and
   only then replaces the in-memory list, increments its revision and notifies. Changes also
   trigger the automatic copies of the database.
4. **Commands**: `bookmarks:add`, `bookmarks:addFolder`, `bookmarks:addTab` (the main process reads
   the tab's address and title; returns the existing bookmark for that address instead of adding
   a second), `bookmarks:update`, `bookmarks:move`, `bookmarks:delete`, `bookmarks:import`,
   `bookmarks:export` — main window only; `bookmarks:open { bookmarkId, newTab }` — the main
   process resolves the address from the store and the target from the sender (a tab window:
   its own tab; the main window: the active tab of the active account at that moment), so a click
   right after switching accounts cannot open the bookmark in the previous one.
5. **State**: `AppState.bookmarks` is sent to a window only when the bookmark revision changed
   since it last got them (`StatePublisher` tracks a second revision); tab windows receive them too.
6. **HTML** (`src/core/domain/bookmark-html.ts`, pure): the writer reproduces Chrome's export
   (CRLF, four-space indentation, titles on one line) and escapes `& < > " '` in titles and
   addresses — Chrome decodes them in both. The reader tokenises tags without an HTML engine:
   case-insensitive `DL`/`DT`/`H3`/`A`, `DD`/`HR` ignored, standard and numeric entities decoded
   once; it counts nodes and depth while parsing and stops early above the limits. Empty folders
   are kept (Chrome's file importer drops them; keeping them loses nothing); the empty
   bookmarks-bar wrapper itself is not. Placement implements Chrome's three rules; the result is
   validated again (limits, depth after the wrapper folders) before anything is written.
7. **Keys**: `matchShortcut` gains Ctrl+D, Ctrl+Shift+B, Ctrl+Shift+O. `ViewEngine` intercepts them
   only for pages of the main window (in tab windows the page gets them) and ignores auto-repeat
   of Ctrl+D.

## Risks / Trade-offs

- [Very large bookmark sets make each bookmark change push a big state] → limits bound it (about
  25 MB in the worst case, typically a few kilobytes); revisit with on-demand reads if needed.
- [Ctrl+D is taken from websites in the main window] → like the app's other shortcuts; tab windows
  leave it to the page.
- [Chrome's import drops empty folders] → only affects files going into Chrome; ZE keeps them.
- [Configuration backups do not contain bookmarks] → documented; *Export…* moves them; automatic
  database copies protect them; follow-up issue.
