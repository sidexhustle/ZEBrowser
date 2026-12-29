import { create, type StoreApi, type UseBoundStore } from 'zustand'
import { DEFAULT_SETTINGS } from '@core/domain/types'
import type { AppState, CommandName, CommandPayload, ZeBridge } from '@core/ipc/contract'
import { useUi } from '@/state/ui-store'
import type { WorkspaceState } from '@/state/workspace-types'
import { useBrowserState } from './browser-state'

/**
 * Workspace mirrored from the desktop app's main process. Actions are sent as commands; the
 * resulting state is pushed back (throttled). Selection stays authoritative: optimistic
 * selections can be rolled back by an older push and close find bars or route actions wrongly.
 */
export function createDesktopWorkspaceStore(bridge: ZeBridge): UseBoundStore<StoreApi<WorkspaceState>> {
  const call = <C extends CommandName>(command: C, payload: CommandPayload<C>) => {
    bridge.invoke(command, payload).catch((error: unknown) => {
      useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
    })
  }
  const noop = () => {}

  const store = create<WorkspaceState>()((set) => ({
    groups: [],
    accounts: [],
    settings: DEFAULT_SETTINGS,
    sessions: {},
    activeAccountId: null,
    blockedCount: 0,
    firstLaunch: false,
    ready: false,

    selectAccount: (accountId) => call('account:select', { accountId }),
    selectTab: (accountId, tabId) => call('tab:select', { accountId, tabId }),
    openTab: (accountId, url, options) => call('tab:open', { accountId, url, background: options?.background }),
    closeTab: (accountId, tabId) => call('tab:close', { accountId, tabId }),
    reopenClosedTab: (accountId) => call('tab:reopen', { accountId }),
    navigate: (accountId, tabId, input) => call('tab:navigate', { accountId, tabId, input }),
    goBack: (accountId, tabId) => call('tab:back', { accountId, tabId }),
    goForward: (accountId, tabId) => call('tab:forward', { accountId, tabId }),
    reload: (accountId, tabId) => call('tab:reload', { accountId, tabId }),
    stop: (accountId, tabId) => call('tab:stop', { accountId, tabId }),
    goHome: (accountId, tabId) => call('tab:home', { accountId, tabId }),

    addAccount: (draft) => call('account:add', { draft }),
    duplicateAccount: (accountId) => call('account:duplicate', { accountId }),
    updateAccount: (accountId, patch) => call('account:update', { accountId, patch }),
    deleteAccount: (accountId) => call('account:delete', { accountId }),
    moveAccount: (accountId, delta) => call('account:move', { accountId, delta }),
    moveAccountToGroup: (accountId, groupId) => call('account:moveToGroup', { accountId, groupId }),

    addGroup: (name) => call('group:add', { name }),
    renameGroup: (groupId, name) => call('group:rename', { groupId, name }),
    toggleGroup: (groupId) => {
      set((state) => ({ groups: state.groups.map((group) => (group.id === groupId ? { ...group, collapsed: !group.collapsed } : group)) }))
      call('group:toggle', { groupId })
    },
    moveGroup: (groupId, delta) => call('group:move', { groupId, delta }),
    deleteGroup: (groupId, mode) => call('group:delete', { groupId, mode }),

    sleepAccount: (accountId) => call('account:sleep', { accountId }),
    sleepAllBackground: () => call('account:sleepAllBackground', {}),
    markRead: (accountId) => call('account:markRead', { accountId }),
    clearAccountData: async (accountId, scope) => {
      try {
        await bridge.invoke('account:clearData', { accountId, scope })
        return true
      } catch (error) {
        useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
        return false
      }
    },

    updateSettings: (patch) => {
      set((state) => ({ settings: { ...state.settings, ...patch } }))
      call('settings:update', { patch })
    },

    saveScroll: noop,
    simulatePageState: noop,
    simulateNotification: noop,
    sleepIdleAccounts: noop,
    importConfig: noop,
    loadSample: noop,
    resetToFirstLaunch: noop,
  }))

  let revision = 0
  let hasConfig = false
  const apply = (state: AppState) => {
    if (state.revision <= revision) return
    revision = state.revision
    if (state.config) hasConfig = true
    store.setState({ ...(state.config ?? {}), ...state.runtime, ready: hasConfig })
    useBrowserState.setState({
      downloads: state.downloads,
      prompts: state.prompts,
      permissions: state.permissions,
      logins: state.logins,
      loginFormTabs: state.loginFormTabs,
      find: state.find,
      zoomPercent: state.zoomPercent,
      fullscreen: state.fullscreen,
      adblock: state.adblock,
      app: state.app,
      notificationStatus: state.notificationStatus,
      updates: state.updates,
      signInCheck: state.signInCheck,
      // Sent only when they changed.
      ...(state.bookmarks ? { bookmarks: state.bookmarks } : {}),
    })
  }
  bridge.onState(apply)
  void bridge.invoke('state:get', {}).then(apply)
  return store
}
