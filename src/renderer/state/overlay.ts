import { useEffect } from 'react'
import { create } from 'zustand'

/**
 * Web pages are drawn by the desktop app on top of the UI. Whenever something of the UI may
 * overlap the page area — an open menu, select list or dialog, or the settings page — the page
 * is hidden so it does not cover it.
 */
interface OverlayState {
  /** Components that cover the page while mounted (e.g. the settings page). */
  count: number
  /** An open menu, list or dialog is present (detected in the DOM). */
  portal: boolean
}

export const useOverlays = create<OverlayState>()(() => ({ count: 0, portal: false }))

export const selectCovered = (state: OverlayState) => state.count > 0 || state.portal

/** Only menus and dialogs cover the page: a still picture of it can stay visible around them. */
export const selectPartlyCovered = (state: OverlayState) => state.count === 0 && state.portal

/** Registers a component that covers the page area while it is mounted. */
export function useOverlay(active = true): void {
  useEffect(() => {
    if (!active) return
    useOverlays.setState((state) => ({ count: state.count + 1 }))
    return () => useOverlays.setState((state) => ({ count: Math.max(0, state.count - 1) }))
  }, [active])
}

/** Open Radix menus, select lists and dialogs are rendered in portals directly under <body>. */
const PORTAL_CONTENT = '[data-radix-popper-content-wrapper], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'

function hasOpenPortal(root: Element | null): boolean {
  return [...document.body.children].some(
    (child) => child !== root && (child.matches(PORTAL_CONTENT) || child.querySelector(PORTAL_CONTENT) !== null),
  )
}

/** Keeps `portal` up to date; returns a function that stops watching. */
export function watchOverlayPortals(root: Element | null): () => void {
  const update = () => {
    const portal = hasOpenPortal(root)
    if (portal !== useOverlays.getState().portal) useOverlays.setState({ portal })
  }
  const observer = new MutationObserver(update)
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state', 'role'] })
  update()
  return () => observer.disconnect()
}
