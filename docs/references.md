# Reference products

ZE Browser was designed after studying existing products during the v0.1 research phase
([research notes](research.md)). This page records what was taken from each and how certain that
knowledge is. Concrete behaviours and the decision for each are in
[product/reference-behaviors.md](product/reference-behaviors.md).

## Ground rules

- **No code, assets, icons, texts or branding of reference products were copied.** Website icons in
  ZE Browser are generic icons; real website icons (favicons) are loaded from the websites at run
  time.
- Reference repositories were used only temporarily, as **research material**. They are not part
  of this repository, not dependencies and not part of the build, and may be deleted at any time
  (REQUIREMENTS 32).
- Two references are also ordinary libraries, used under their own licences: Ghostery's filter
  engine (npm package `@ghostery/adblocker`) and shadcn/ui, whose components were generated into
  `src/renderer/components/ui/` with its command-line tool, as that project intends.
- Owner decisions in [PRODUCT.md](../PRODUCT.md) override anything a reference does.

**Evidence levels:** *Verified (source)* — seen in public source code during the research;
*Verified (product)* — observed in an installed copy or public product material; *Assumption* —
reasoned or remembered, not verified.

## References

| Reference | What was taken | Evidence |
|---|---|---|
| **[Biscuit](https://eatbiscuit.com)** — primary functional reference | Account model (group → website login → tabs, with separate logins per entry); one-click switching from a sidebar with collapsible groups; unread shown as dot or number; settings organised in sections (General, Appearance, Notifications, Shortcuts, Import/Export, Site permissions); backup and restore that warns that sessions of removed entries are deleted and backs up the current configuration first; global ad blocker based on Ghostery | Verified (product: installed copy 2.2.15 and public website) |
| **[Zen Browser](https://github.com/zen-browser/desktop)** | Visual hierarchy: restrained surfaces, content framed calmly, a compact toolbar (≈ 38 px). Avoided: compact mode that hides the sidebar, workspaces that hide other tabs | Verified (source) |
| **[Sidebery](https://github.com/mbnuqw/sidebery)** | Vertical navigation in a sidebar; separate visual states per item (active, sleeping, audible, unread, loading); a colour marker per isolated session; counts. Avoided: tree nesting of accounts and tabs | Verified (source) |
| **[Min](https://github.com/minbrowser/min)** | Minimal, compact controls; tabs that flex; close buttons on hover. Avoided: address editing hidden inside the tab, protection state hidden in a per-site menu | Verified (source). Keyboard-first use as inspiration: assumption |
| **[Ferdium](https://github.com/ferdium/ferdium-app)** | Multi-account service lifecycle: an isolated persistent partition per service, per-service hibernation; badges with "count = direct notification, dot = indirect activity". Avoided: workspace drawer that filters the sidebar (several clicks to reach another workspace), feature sprawl | Verified (source) |
| Ferdium — why same-site accounts are hard to tell apart | Its sidebar is icon-only with names off by default, and every instance of a service shows the same service icon (verified). That this is the main cause of confusion between same-site accounts is an **assumption**; ZE Browser therefore always shows names, personal avatars and colours | Verified (source) + assumption |
| **Sidekick** (discontinued) | Named by the owner as an inspiration for a browser built around a sidebar of web apps. Not examined in the research; no specific behaviour was taken | Assumption |
| **[Electron Fiddle](https://github.com/electron/fiddle)** | General inspiration for organising an Electron + TypeScript project (separate main, preload and renderer code). Only noted for the Electron phase in the research, not examined in detail | Assumption |
| **[Ghostery adblocker](https://github.com/ghostery/adblocker)** | The filter engine itself (used as a library), its "ads and tracking" list selection and engine serialisation. Its Electron adapter was evaluated and not used ([decision 0006](decisions/0006-global-adblock-ghostery-engine.md)) | Verified (source and use) |
| **[shadcn/ui](https://ui.shadcn.com)** | Components built on Radix primitives, the compact "Mira" style, CSS-variable design tokens, the `cn` helper. Its Sidebar component was not used (it targets web apps); the sidebar is built from primitives | Verified (source) |
