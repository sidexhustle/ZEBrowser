# 0009. TypeScript 6, ESLint with typescript-eslint, Prettier and dependency-cruiser

- **Status:** Accepted
- **Date:** 2026-12-19
- **Related:** [#5], [#8]; files: `tsconfig.*.json`, `eslint.config.js`, `.prettierrc.json`, `.dependency-cruiser.cjs`

## Context

Much of the code is written or changed by AI agents. Mistakes that matter most in an Electron app
are asynchronous ones (forgotten `await`, promises passed where a callback is expected) and
boundary violations (UI code reaching Node.js or Electron). Checks must be fast enough to run
before every commit (`npm run verify`) and in CI.

## Decision

- **TypeScript ~6.0** in strict mode (plus `noUnusedLocals`, `noUnusedParameters`,
  `noImplicitOverride`, `verbatimModuleSyntax`), split into projects: `tsconfig.node.json` (core,
  modules, infrastructure, bootstrap, preload), `tsconfig.web.json` (renderer, core) and
  `tsconfig.tests.json` (tests, scripts, configs); `npm run typecheck` runs `tsc -b`.
- **ESLint 10** (flat config) with **typescript-eslint**'s type-aware recommended rules,
  `eslint-plugin-react-hooks` for the UI, and project rules (consistent type imports, `eqeqeq`,
  no `console.log`, no Electron or `node:*` imports in the renderer).
- **Prettier** for formatting (no semicolons, single quotes, 140 columns); Markdown is not reformatted.
- **dependency-cruiser** enforces the layer rules and forbids circular dependencies
  ([0002](0002-layered-modular-monolith.md)). `npm run lint` runs ESLint and dependency-cruiser.

**Why not TypeScript 7:** the native TypeScript 7 compiler is much faster, but the installed
typescript-eslint supports TypeScript `>=4.8.4 <6.1.0`. Moving to 7 would disable type-aware linting.

**Why not oxlint:** much faster than ESLint, but its type-aware rules (tsgolint) require
TypeScript 7. Without them the most valuable rules (`no-floating-promises`, `no-misused-promises`)
would be lost. At the current code size, ESLint's speed is not a bottleneck.

## Alternatives considered

| Option | Why not |
|---|---|
| TypeScript 7 + ESLint | typescript-eslint does not support TypeScript 7 (see above). |
| TypeScript 7 + oxlint with type-aware rules | Possible later; today it would mean replacing the whole lint setup and React Hooks rules at once. |
| ESLint import restrictions only (no dependency-cruiser) | Path-based layer rules and cycle detection across the whole graph are simpler and clearer in dependency-cruiser. |

## Consequences

**Positive**

- Type-aware rules on all source, test and script code; boundary violations fail the build.
- One formatting style, so agent-generated diffs stay small.

**Negative**

- Slower type checking and linting than native tools.
- The project stays on TypeScript below 6.1 until typescript-eslint supports newer versions.

## Revisit when

- typescript-eslint supports TypeScript 7, or oxlint's type-aware mode covers the rules we rely on
  with a TypeScript version we can use.
- Lint or type-check time becomes a bottleneck.

[#5]: https://github.com/sidexhustle/ZEBrowser/issues/5
[#8]: https://github.com/sidexhustle/ZEBrowser/issues/8
