import { useLayoutEffect } from 'react'
import { matchShortcut } from '@core/shortcuts'
import { executeIntent } from './intents'

/**
 * Global keyboard shortcuts while the app's own UI has focus (see SHORTCUTS for the list). Attached
 * in a layout effect, before the first paint, so no key pressed once the UI is visible is lost.
 */
export function useShortcuts() {
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const ctrl = event.ctrlKey || event.metaKey
      // The app owns these keys: never let the window close, reload or open another window.
      if (event.key === 'F5' || (ctrl && ['w', 't', 'r', 'l', 'n'].includes(event.key.toLowerCase()))) event.preventDefault()
      const intent = matchShortcut({ key: event.key, ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey })
      // Holding Ctrl+D must not bookmark the page again and again.
      if (intent?.type === 'bookmark-page' && event.repeat) return event.preventDefault()
      if (intent && executeIntent(intent)) event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
