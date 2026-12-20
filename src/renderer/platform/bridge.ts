import type { ZeBridge } from '@core/ipc/contract'

declare global {
  interface Window {
    /** Provided by the desktop app's preload script; absent in the browser mock mode. */
    ze?: ZeBridge
  }
}

/** Running inside the desktop app with real websites (fixed at build time). */
export const isDesktop: boolean = __ZE_DESKTOP__

/** Bridge to the desktop app's main process, or null in the browser-only mock mode. */
export const bridge: ZeBridge | null = isDesktop && typeof window !== 'undefined' ? (window.ze ?? null) : null

/** Running in the browser with synthetic accounts and simulated websites (UI review and UI tests). */
export const isMockMode = !isDesktop
