/**
 * Keyboard shortcuts, shared by the UI (keys pressed in the app's own controls) and the main
 * process (keys pressed while a website has focus). Both resolve keys with `matchShortcut`
 * and then perform the same intent, so behaviour cannot drift apart.
 */

export type ShortcutIntent =
  | { type: 'account-index'; index: number }
  | { type: 'account-step'; delta: -1 | 1 }
  | { type: 'find-account' }
  | { type: 'tab-new' }
  | { type: 'tab-close' }
  | { type: 'tab-reopen' }
  | { type: 'tab-step'; delta: -1 | 1 }
  /** 0-based tab position; -1 means the last tab. */
  | { type: 'tab-index'; index: number }
  | { type: 'focus-address' }
  | { type: 'reload' }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'home' }
  | { type: 'find-in-page' }
  | { type: 'zoom'; action: 'in' | 'out' | 'reset' }
  | { type: 'settings' }
  | { type: 'toggle-fullscreen' }
  /** Bookmark the page of the current tab (or edit its bookmark). */
  | { type: 'bookmark-page' }
  | { type: 'toggle-bookmarks-bar' }
  /** Settings › Bookmarks. */
  | { type: 'bookmark-manager' }
  /** A notification activated an account in the main process. */
  | { type: 'show-browser' }

export interface KeyInput {
  /** DOM `KeyboardEvent.key` value (Electron's `Input.key` uses the same names). */
  key: string
  ctrl: boolean
  alt: boolean
  shift: boolean
  meta: boolean
}

export function matchShortcut({ key, ctrl: control, alt, shift, meta }: KeyInput): ShortcutIntent | null {
  const ctrl = control || meta
  const lower = key.length === 1 ? key.toLowerCase() : key

  if (alt && !ctrl) {
    if (/^[1-9]$/u.test(key)) return { type: 'account-index', index: Number(key) - 1 }
    if (key === 'ArrowUp') return { type: 'account-step', delta: -1 }
    if (key === 'ArrowDown') return { type: 'account-step', delta: 1 }
    if (key === 'ArrowLeft') return { type: 'back' }
    if (key === 'ArrowRight') return { type: 'forward' }
    if (key === 'Home') return { type: 'home' }
    return null
  }
  if (key === 'F5' && !alt) return { type: 'reload' }
  if (key === 'F11' && !ctrl && !alt) return { type: 'toggle-fullscreen' }
  if (!ctrl || alt) return null

  if (shift && lower === 't') return { type: 'tab-reopen' }
  if (key === 'Tab') return { type: 'tab-step', delta: shift ? -1 : 1 }
  if (shift && lower === 'b') return { type: 'toggle-bookmarks-bar' }
  if (shift && lower === 'o') return { type: 'bookmark-manager' }
  if (shift) return null
  if (/^[1-8]$/u.test(key)) return { type: 'tab-index', index: Number(key) - 1 }
  switch (lower) {
    case '9':
      return { type: 'tab-index', index: -1 }
    case 't':
      return { type: 'tab-new' }
    case 'w':
      return { type: 'tab-close' }
    case 'k':
      return { type: 'find-account' }
    case 'l':
      return { type: 'focus-address' }
    case 'r':
      return { type: 'reload' }
    case 'f':
      return { type: 'find-in-page' }
    case 'd':
      return { type: 'bookmark-page' }
    case ',':
      return { type: 'settings' }
    case '+':
    case '=':
      return { type: 'zoom', action: 'in' }
    case '-':
      return { type: 'zoom', action: 'out' }
    case '0':
      return { type: 'zoom', action: 'reset' }
    default:
      return null
  }
}

/** Shortcut list shown in Settings › Keyboard shortcuts. */
export const SHORTCUTS: { keys: string; action: string; section: 'Accounts' | 'Tabs' | 'Page' | 'App' }[] = [
  { keys: 'Alt+1 … Alt+9', action: 'Switch to account 1–9 (in sidebar order)', section: 'Accounts' },
  { keys: 'Alt+↑ / Alt+↓', action: 'Previous / next account', section: 'Accounts' },
  { keys: 'Ctrl+K', action: 'Find account', section: 'Accounts' },
  { keys: 'Ctrl+T', action: 'New tab in the current account', section: 'Tabs' },
  { keys: 'Ctrl+W', action: 'Close tab', section: 'Tabs' },
  { keys: 'Ctrl+Shift+T', action: 'Reopen closed tab', section: 'Tabs' },
  { keys: 'Ctrl+Tab / Ctrl+Shift+Tab', action: 'Next / previous tab', section: 'Tabs' },
  { keys: 'Ctrl+1 … Ctrl+8, Ctrl+9', action: 'Go to tab 1–8, last tab', section: 'Tabs' },
  { keys: 'Ctrl+L', action: 'Edit address', section: 'Page' },
  { keys: 'Alt+← / Alt+→', action: 'Back / forward', section: 'Page' },
  { keys: 'F5 / Ctrl+R', action: 'Reload', section: 'Page' },
  { keys: 'Alt+Home', action: 'Home page of the account', section: 'Page' },
  { keys: 'Ctrl+F', action: 'Find in page', section: 'Page' },
  { keys: 'Ctrl+Plus / Ctrl+Minus / Ctrl+0', action: 'Zoom in / out / reset', section: 'Page' },
  { keys: 'Ctrl+D', action: 'Bookmark this page', section: 'Page' },
  { keys: 'Ctrl+Shift+B', action: 'Show or hide the bookmarks bar', section: 'App' },
  { keys: 'Ctrl+Shift+O', action: 'Bookmarks (in Settings)', section: 'App' },
  { keys: 'F11', action: 'Full screen', section: 'App' },
  { keys: 'Ctrl+,', action: 'Settings', section: 'App' },
  { keys: 'Esc', action: 'Close settings, dialog or find bar', section: 'App' },
]

/**
 * Shortcuts the app keeps even while a website has keyboard focus (like Chrome's reserved keys).
 * Others, such as Ctrl+K, are left to websites, which often use them themselves.
 */
export function isReservedInPage(intent: ShortcutIntent): boolean {
  return intent.type !== 'find-account'
}

/** Intents that need the app's own controls to have keyboard focus (e.g. the address field). */
export function needsUiFocus(intent: ShortcutIntent): boolean {
  return (
    intent.type === 'focus-address' ||
    intent.type === 'find-in-page' ||
    intent.type === 'find-account' ||
    intent.type === 'settings' ||
    intent.type === 'bookmark-page' ||
    intent.type === 'bookmark-manager'
  )
}

/** Bookmark shortcuts act in the main window only; in a tab window the key goes to its page. */
export function isMainWindowOnly(intent: ShortcutIntent): boolean {
  return intent.type === 'bookmark-page' || intent.type === 'toggle-bookmarks-bar' || intent.type === 'bookmark-manager'
}
