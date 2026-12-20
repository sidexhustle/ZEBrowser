import { useLayoutEffect } from 'react'
import { matchShortcut, type ShortcutIntent } from '@core/shortcuts'
import { FOCUS_ADDRESS_EVENT } from '@/features/browser/BrowserControls'
import { openFindBar } from '@/features/browser/FindBar'
import { bridge } from '@/platform/bridge'
import type { FixedPageTarget } from '@/state/page-target'
import { useWorkspace } from '@/state/workspace-store'

/**
 * Performs a keyboard shortcut in a tab window: page shortcuts act on its own page, Ctrl+W closes
 * the window (which moves the page back to the main window). Account and tab shortcuts belong to
 * the main window and do nothing here. Returns false when the shortcut does not apply.
 */
export function executeTabWindowIntent(intent: ShortcutIntent, target: FixedPageTarget): boolean {
  const ws = useWorkspace.getState()
  const { accountId, tabId } = target
  switch (intent.type) {
    case 'focus-address':
      window.dispatchEvent(new Event(FOCUS_ADDRESS_EVENT))
      return true
    case 'reload':
      ws.reload(accountId, tabId)
      return true
    case 'back':
      ws.goBack(accountId, tabId)
      return true
    case 'forward':
      ws.goForward(accountId, tabId)
      return true
    case 'home':
      ws.goHome(accountId, tabId)
      return true
    case 'find-in-page':
      openFindBar()
      return true
    case 'zoom':
      void bridge?.invoke('zoom:change', { action: intent.action })
      return true
    case 'toggle-fullscreen':
      void bridge?.invoke('window:toggleFullscreen', {})
      return true
    case 'tab-close':
      // Closed by the main process like the X button, so the page and its popups move back first.
      void bridge?.invoke('window:close', {})
      return true
    default:
      return false
  }
}

/** Keyboard shortcuts while the tab window's own controls have focus (see executeTabWindowIntent). */
export function useTabWindowShortcuts(target: FixedPageTarget | null): void {
  useLayoutEffect(() => {
    if (!target) return
    const onKeyDown = (event: KeyboardEvent) => {
      const ctrl = event.ctrlKey || event.metaKey
      // The app owns these keys: never let the window reload or open another window by itself.
      if (event.key === 'F5' || (ctrl && ['w', 't', 'r', 'l', 'n'].includes(event.key.toLowerCase()))) event.preventDefault()
      const intent = matchShortcut({ key: event.key, ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey })
      if (intent && executeTabWindowIntent(intent, target)) event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [target])
}
