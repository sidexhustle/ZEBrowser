# 0013. MIT licence and generated third-party notices

- **Status:** Accepted — decided 2026-12-19 under the owner's delegation to complete v1.0 ([#3])
- **Date:** 2026-12-19
- **Related:** [#3]; `LICENSE`, `vite.shared.ts` (`bundledPackages`), `scripts/third-party-notices.mjs`

## Context

The source code was public without a licence ("all rights reserved"). The app bundles about 90 npm
packages (MIT, Apache-2.0 and the Ghostery engine under MPL-2.0) plus Electron and Chromium.
Permissive licences require their notices in distributions; MPL-2.0 requires telling recipients
where the source code is.

## Decision

- ZE Browser is licensed under the **MIT License** (`LICENSE`).
- Every desktop build records the npm packages that actually end up in the main, preload and UI
  bundles (`third-party-<bundle>.json`). Packaging writes `app\THIRD-PARTY-NOTICES.txt` with each
  package's name, version, licence, source address and licence text, and copies `LICENSE` to
  `app\LICENSE.txt`. electron-builder adds Electron's and Chromium's licences.
- The portable smoke test fails when the licence or notices are missing.

## Alternatives considered

| Option | Why not |
|---|---|
| Apache-2.0 | Patent grant is irrelevant for a personal project; longer and heavier for contributors. |
| GPL-3.0 | Copyleft is not needed and complicates reuse; MIT is compatible with all bundled licences. |
| Hand-written notices | Drift from the real bundle; generated notices follow dependency updates automatically. |

## Consequences

- Anyone may use, modify and redistribute the code with the copyright notice.
- Notices are always in sync with what is shipped; new packages appear without manual work.

[#3]: https://github.com/sidexhustle/ZEBrowser/issues/3
