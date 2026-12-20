# 0007. Native web views drawn above the UI: hide the page under menus and dialogs, native tooltips, bars that shrink the page area

- **Status:** Accepted
- **Date:** 2026-12-19
- **Related:** [#22], [#23], [#65]; code: `src/renderer/features/web-content/NativeViewHost.tsx`,
  `src/renderer/state/overlay.ts`, `src/renderer/features/browser/IconButton.tsx`,
  `ViewEngine.setLayout` in `src/infrastructure/browser/view-engine.ts`

## Context

Web pages are Electron `WebContentsView`s ([0001](0001-electron-views-and-account-partitions.md)).
They are native child views composited **above** the UI's HTML. Any HTML element that overlaps the
page area — a dropdown menu, a context menu, a select list, a dialog, a tooltip, the settings page —
would be hidden behind the page.

## Decision

1. **Layout from the UI:** a placeholder element (`NativeViewHost`) reports its bounds (CSS pixels)
   with `view:layout` whenever its size or the window size changes; the main process positions the
   visible page exactly there. The UI itself is never zoomed, so CSS pixels equal Electron's
   device-independent pixels at any Windows display scaling.
2. **Hide the page while something covers it:** the UI detects open Radix portals (menus, dialogs,
   list boxes) with a `MutationObserver`, and components such as the settings page register
   themselves with `useOverlay()`. While anything is open, `view:layout` carries `overlay: true`
   and the main process hides the page; it is shown again when the overlay closes.
3. **Native tooltips:** in the desktop app, icon buttons and account rows use the HTML `title`
   attribute, which Windows draws on top of everything; the mock mode keeps the styled tooltips.
4. **Bars instead of overlays:** the find bar, permission/link prompts and notices are real rows
   above the page area, so the page shrinks instead of being covered.
5. **Title bar:** the window is frameless; Windows draws its caption buttons in the 36 px tab-strip
   row (`titleBarOverlay`), and the UI reserves their width with `env(titlebar-area-width)`.

## Alternatives considered

| Option | Why not |
|---|---|
| Off-screen rendering of pages into the UI | High CPU and latency; input handling becomes complex. |
| `<webview>` in the DOM (normal layering) | Discouraged by Electron ([0001](0001-electron-views-and-account-partitions.md)). |
| A separate transparent window for menus | Focus, z-order and flicker problems; much more code. |
| Screenshot of the page behind menus | Adopted as an addition in v1.0 ([#65]): see below. |

## Consequences

**Positive**

- Correct layering with little code; no rendering overhead.
- The page keeps running while hidden (media, uploads, timers).

**Negative**

- While a menu or dialog is open the live page is hidden. Since v1.0 ([#65]) the main process first
  captures the page (at most 250 ms) and the UI shows that still picture in its place; the full
  settings page needs none. A capture for an overlay that already closed is discarded.
- Native tooltips look different from the app's styled tooltips and use Windows' delay.
- New overlay components must render through a detectable portal (Radix role) or call `useOverlay()`;
  otherwise they will be hidden behind the page.

## Revisit when

- Electron supports drawing HTML above native views.
- The still picture turns out too slow on very large screens.

[#22]: https://github.com/sidexhustle/ZEBrowser/issues/22
[#23]: https://github.com/sidexhustle/ZEBrowser/issues/23
[#65]: https://github.com/sidexhustle/ZEBrowser/issues/65
