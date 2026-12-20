# Dependency advisories

ZE Browser ships no `node_modules`: every library is bundled into the app at build time, and the
portable package lists them in `app\THIRD-PARTY-NOTICES.txt`. `npm audit` therefore mostly reports
**build tools**. This page records how advisories are handled ([#68](https://github.com/sidexhustle/ZEBrowser/issues/68)).

## State at v1.0.0

- `package.json` `overrides` move build-tool dependencies to patched versions where the upgrade is
  compatible, verified by the full release verification (portable package, smoke test and real
  portable-update tests) and by `npm run db:generate` (drizzle-kit loads the schema):
  - `tar` → 8.x (all node-tar advisories, including the high-severity symlink issues);
  - `semver` 7.8.x and `minimatch` 11.x for `app-builder-lib`;
  - `esbuild` 0.25.x for drizzle-kit's `@esbuild-kit/core-utils` (development-server advisory).
- Remaining: 10 moderate findings that all stem from one `glob` advisory (absolute `ignore`
  patterns with `root`/`cwd`) in old dependency chains of electron-builder (`@electron/asar`,
  `rimraf`, `temp`, `electron-winstaller`). Those chains require the callback API of `glob` 7, so
  they cannot be overridden. Accepted: build-time only, our own trusted inputs, no `ignore` patterns
  from outside.

## Rules for agents

1. Run `npm audit` when updating dependencies; never run `npm audit fix --force` (it downgrades
   electron-builder and drizzle-kit to old majors).
2. Prefer upgrading the direct dependency. Use `overrides` only for compatible patched versions,
   then run `npm run verify:release` and `npm run db:generate`.
3. Anything that reaches the shipped bundle (React, Radix, zod, Drizzle ORM, electron-log, the
   Ghostery engine, …) must be fixed before the next release.
4. Update this page and the related issue with the remaining findings and the reason they are accepted.
