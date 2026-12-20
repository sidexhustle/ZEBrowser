/**
 * Fixed at build time by `rendererConfig()` in vite.shared.ts: `true` in the desktop app's UI,
 * `false` in the browser-only mock mode. Mock-only code is loaded through dead branches such as
 * `__ZE_DESKTOP__ ? null : await import(...)`, so the desktop bundle never contains it.
 */
declare const __ZE_DESKTOP__: boolean
