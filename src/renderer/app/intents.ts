import type { ShortcutIntent } from '@core/shortcuts'
import { BOOKMARK_PAGE_EVENT } from '@/features/bookmarks/bookmark-actions'
import { FOCUS_ADDRESS_EVENT } from '@/features/browser/BrowserControls'
import { openFindBar } from '@/features/browser/FindBar'
import { bridge } from '@/platform/bridge'
import { useUi } from '@/state/ui-store'
import { orderedAccounts, useWorkspace } from '@/state/workspace-store'

/**
 * Performs a keyboard shortcut. Used for keys pressed in the app's own controls and for keys the
 * desktop app forwards while a web page has focus. Returns false when the shortcut does not apply.
 */
export function executeIntent(intent: ShortcutIntent): boolean {
  const ui = useUi.getState()
  const ws = useWorkspace.getState()
  if (intent.type === 'show-browser') {
    if (ui.accountDialog || ui.deleteAccountId || ui.clearDataAccountId || ui.deleteGroupId || ui.hasUnsavedChanges) {
      ui.toast('Account opened. Finish editing to show its page.')
    } else {
      ui.closeSettings()
      ui.setFilterOpen(false)
      requestAnimationFrame(() => {
        void bridge?.invoke('view:focusPage', {})
      })
    }
    return true
  }
  if (ui.accountDialog || ui.deleteAccountId || ui.clearDataAccountId || ui.deleteGroupId || ui.bookmarkDialog || ui.deleteBookmarkId)
    return false
  if (intent.type === 'settings') {
    ui.openSettings()
    return true
  }
  if (intent.type === 'toggle-fullscreen') {
    void bridge?.invoke('window:toggleFullscreen', {})
    return Boolean(bridge)
  }
  if (intent.type === 'bookmark-manager') {
    // Switching the settings section would discard a form being edited there.
    if (ui.hasUnsavedChanges) ui.toast('Save or discard your changes first.')
    else ui.openSettings('bookmarks')
    return true
  }
  if (intent.type === 'toggle-bookmarks-bar') {
    ws.updateSettings({ bookmarksBar: !ws.settings.bookmarksBar })
    return true
  }
  if (ui.settingsOpen) return false

  const accounts = orderedAccounts(ws)
  const active = ws.activeAccountId
  if (intent.type === 'account-index') {
    const target = accounts[intent.index]
    if (target) ws.selectAccount(target.id)
    return true
  }
  if (intent.type === 'account-step') {
    if (accounts.length === 0) return true
    const index = accounts.findIndex((account) => account.id === active)
    ws.selectAccount(accounts[(index + intent.delta + accounts.length) % accounts.length].id)
    return true
  }
  if (intent.type === 'find-account') {
    ui.setFilterOpen(true)
    return true
  }
  if (!active) return false

  const session = ws.sessions[active]
  const tabs = session?.tabs ?? []
  const tabIndex = tabs.findIndex((tab) => tab.id === session?.activeTabId)
  const tabId = session?.activeTabId
  switch (intent.type) {
    case 'tab-reopen':
      ws.reopenClosedTab(active)
      return true
    case 'tab-new':
      ws.openTab(active)
      return true
    case 'tab-close':
      if (tabId) ws.closeTab(active, tabId)
      return true
    case 'tab-step':
      if (tabs.length) ws.selectTab(active, tabs[(tabIndex + intent.delta + tabs.length) % tabs.length].id)
      return true
    case 'tab-index': {
      const target = intent.index === -1 ? tabs[tabs.length - 1] : tabs[intent.index]
      if (target) ws.selectTab(active, target.id)
      return true
    }
    case 'focus-address':
      window.dispatchEvent(new Event(FOCUS_ADDRESS_EVENT))
      return true
    case 'find-in-page':
      if (!bridge || !tabId) return false
      openFindBar()
      return true
    case 'zoom':
      if (!bridge) return false
      void bridge.invoke('zoom:change', { action: intent.action })
      return true
    case 'bookmark-page':
      if (!bridge || !tabId) return false
      window.dispatchEvent(new Event(BOOKMARK_PAGE_EVENT))
      return true
    default:
      break
  }
  if (!tabId) return false
  switch (intent.type) {
    case 'reload':
      ws.reload(active, tabId)
      return true
    case 'back':
      ws.goBack(active, tabId)
      return true
    case 'forward':
      ws.goForward(active, tabId)
      return true
    case 'home':
      ws.goHome(active, tabId)
      return true
    default:
      return false
  }
}
