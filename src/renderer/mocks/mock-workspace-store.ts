import { create, type StoreApi, type UseBoundStore } from 'zustand'
import { accountCopy } from '@core/domain/account-copy'
import { hostOf, normalizeUrl } from '@core/domain/navigation'
import {
  deleteGroup as deleteGroupPure,
  insertAccountAfter,
  moveAccountToGroup,
  moveAccountWithinGroup,
  moveItem,
  newId,
} from '@core/domain/ordering'
import { detectSiteId, getSite } from '@core/domain/sites'
import { DEFAULT_SETTINGS, type Account, type AccountId, type TabId } from '@core/domain/types'
import { orderedAccounts, type WorkspaceState } from '@/state/workspace-types'
import { createWorkspace } from './datasets'
import { emptySnapshot, newSession, snapshotFromConfig } from './mock-bootstrap'
import { createTab, moveInHistory, pushHistory, type MockSession, type MockSnapshot, type MockTab } from './mock-navigation'
import { services } from './services'

const MAX_CLOSED_TABS = 10

/** Mock-mode state: like the real workspace, plus each tab's simulated history. */
type MockState = Omit<WorkspaceState, 'sessions'> & { sessions: Record<AccountId, MockSession> }

function withSession(
  state: MockSnapshot,
  accountId: AccountId,
  update: (session: MockSession) => MockSession,
): Pick<MockSnapshot, 'sessions'> | Record<string, never> {
  const session = state.sessions[accountId]
  if (!session) return {}
  return { sessions: { ...state.sessions, [accountId]: update(session) } }
}

function withTab(state: MockSnapshot, accountId: AccountId, tabId: TabId, update: (tab: MockTab) => MockTab) {
  return withSession(state, accountId, (session) => ({
    ...session,
    tabs: session.tabs.map((tab) => (tab.id === tabId ? update(tab) : tab)),
  }))
}

const urlSample = new URLSearchParams(window.location.search).get('sample')
/** A sample opened via ?sample= (development/tests) is temporary and never overwrites saved data. */
const persistEnabled = urlSample !== 'default' && urlSample !== 'stress'

function initialState(): MockSnapshot & { firstLaunch: boolean } {
  const sample = urlSample
  if (sample === 'default' || sample === 'stress') return { ...createWorkspace(sample), firstLaunch: false }
  const stored = services.config.load()
  if (stored) return { ...snapshotFromConfig(stored.config, stored.lastAccountId), firstLaunch: false }
  return { ...emptySnapshot(DEFAULT_SETTINGS), firstLaunch: true }
}

/** Workspace simulated in the browser: synthetic accounts, local mock pages, localStorage. */
export function createMockWorkspaceStore(): UseBoundStore<StoreApi<WorkspaceState>> {
  const useMock = create<MockState>()((set, get) => {
    /** Asks the engine to load a tab's current URL and applies the result if still relevant. */
    const loadTab = (accountId: AccountId, tabId: TabId) => {
      const tab = get().sessions[accountId]?.tabs.find((item) => item.id === tabId)
      if (!tab) return
      const { url, historyIndex } = tab
      if (!normalizeUrl(url)) {
        set((state) => withTab(state, accountId, tabId, (current) => ({ ...current, state: 'invalid-url', title: 'Invalid address' })))
        return
      }
      void services.engine.loadPage(accountId, url, { adblock: get().settings.adblock }).then((result) => {
        set((state) => ({
          blockedCount: state.blockedCount + (result.blocked ?? 0),
          ...withTab(state, accountId, tabId, (current) => {
            if (current.url !== url || current.historyIndex !== historyIndex) return current
            const title = result.state === 'ready' ? result.title : current.title
            const history = current.history.map((entry, index) => (index === historyIndex ? { ...entry, title } : entry))
            return { ...current, state: result.state, title, history, audible: Boolean(result.audible) }
          }),
        }))
      })
    }

    const wake = (accountId: AccountId) => {
      set((state) => withSession(state, accountId, (session) => ({ ...session, waking: true })))
      void services.engine.wakeAccount(accountId).then(() => {
        set((state) =>
          withSession(state, accountId, (session) => ({
            ...session,
            sleeping: false,
            waking: false,
            tabs: session.tabs.map((tab) => (tab.id === session.activeTabId ? { ...tab, state: 'loading' as const } : tab)),
          })),
        )
        const activeTabId = get().sessions[accountId]?.activeTabId
        if (activeTabId) loadTab(accountId, activeTabId)
      })
    }

    /** Deletes the login data of accounts that are about to disappear. */
    const removeDataExcept = (keep: Set<AccountId>) => {
      get()
        .accounts.filter((account) => !keep.has(account.id))
        .forEach((account) => services.engine.deleteAccountData(account.id))
    }

    const openUrlInTab = (accountId: AccountId, tabId: TabId, url: string) => {
      set((state) => withTab(state, accountId, tabId, (tab) => pushHistory(tab, { url, title: hostOf(url) }, 'loading')))
      loadTab(accountId, tabId)
    }

    return {
      ...initialState(),
      ready: true,

      selectAccount: (accountId) => {
        const state = get()
        const session = state.sessions[accountId]
        if (!session) return
        const previous = state.activeAccountId
        const now = Date.now()
        set((current) => {
          let sessions = { ...current.sessions, [accountId]: { ...session, lastActiveAt: now } }
          if (previous && previous !== accountId && sessions[previous]) {
            sessions = { ...sessions, [previous]: { ...sessions[previous], lastActiveAt: now } }
          }
          return { activeAccountId: accountId, sessions }
        })
        if (session.sleeping && !session.waking) wake(accountId)
      },

      selectTab: (accountId, tabId) => set((state) => withSession(state, accountId, (session) => ({ ...session, activeTabId: tabId }))),

      openTab: (accountId, url, options) => {
        const account = get().accounts.find((item) => item.id === accountId)
        if (!account) return
        const target = url ?? account.homeUrl
        const tab = createTab(newId(`${accountId}~tab`), { url: target, title: hostOf(target) }, 'loading')
        set((state) =>
          withSession(state, accountId, (session) => ({
            ...session,
            tabs: [...session.tabs, tab],
            activeTabId: options?.background ? session.activeTabId : tab.id,
          })),
        )
        loadTab(accountId, tab.id)
      },

      closeTab: (accountId, tabId) =>
        set((state) =>
          withSession(state, accountId, (session) => {
            const index = session.tabs.findIndex((tab) => tab.id === tabId)
            if (index < 0) return session
            const tabs = session.tabs.filter((tab) => tab.id !== tabId)
            const activeTabId = session.activeTabId === tabId ? ((tabs[index] ?? tabs[index - 1])?.id ?? null) : session.activeTabId
            return {
              ...session,
              tabs,
              activeTabId,
              closedTabs: [{ ...session.tabs[index], audible: false }, ...session.closedTabs].slice(0, MAX_CLOSED_TABS),
            }
          }),
        ),

      reopenClosedTab: (accountId) => {
        const tab = get().sessions[accountId]?.closedTabs[0]
        if (!tab) return
        set((state) =>
          withSession(state, accountId, (session) => ({
            ...session,
            tabs: [...session.tabs, { ...tab, state: 'loading' }],
            activeTabId: tab.id,
            closedTabs: session.closedTabs.slice(1),
          })),
        )
        loadTab(accountId, tab.id)
      },

      navigate: (accountId, tabId, input) => {
        const url = normalizeUrl(input)
        if (!url) {
          set((state) =>
            withTab(state, accountId, tabId, (tab) => pushHistory(tab, { url: input.trim(), title: 'Invalid address' }, 'invalid-url')),
          )
          return
        }
        openUrlInTab(accountId, tabId, url)
      },

      goBack: (accountId, tabId) => {
        set((state) => withTab(state, accountId, tabId, (tab) => moveInHistory(tab, -1)))
        loadTab(accountId, tabId)
      },

      goForward: (accountId, tabId) => {
        set((state) => withTab(state, accountId, tabId, (tab) => moveInHistory(tab, 1)))
        loadTab(accountId, tabId)
      },

      reload: (accountId, tabId) => {
        const tab = get().sessions[accountId]?.tabs.find((item) => item.id === tabId)
        if (!tab) return
        const url = normalizeUrl(tab.url)
        if (!url) return
        set((state) => withTab(state, accountId, tabId, (current) => ({ ...current, url, state: 'loading' })))
        loadTab(accountId, tabId)
      },

      stop: (accountId, tabId) =>
        set((state) => withTab(state, accountId, tabId, (tab) => (tab.state === 'loading' ? { ...tab, state: 'ready' } : tab))),

      goHome: (accountId, tabId) => {
        const account = get().accounts.find((item) => item.id === accountId)
        if (account) openUrlInTab(accountId, tabId, account.homeUrl)
      },

      saveScroll: (accountId, tabId, scrollTop) =>
        set((state) => withTab(state, accountId, tabId, (tab) => (tab.scrollTop === scrollTop ? tab : { ...tab, scrollTop }))),

      simulatePageState: (accountId, tabId, pageState) =>
        set((state) => withTab(state, accountId, tabId, (tab) => ({ ...tab, state: pageState, audible: false }))),

      addAccount: (draft) => {
        const id = newId('acc')
        let groupId = draft.groupId
        if (!get().groups.some((group) => group.id === groupId)) {
          groupId = get().groups[0]?.id ?? get().addGroup('Accounts')
        }
        const account: Account = { ...draft, groupId, id, siteId: detectSiteId(draft.homeUrl) }
        const session = newSession(id, account.homeUrl, getSite(account.siteId).name, false)
        set((state) => ({
          accounts: [...state.accounts, account],
          sessions: { ...state.sessions, [id]: session },
          activeAccountId: id,
          firstLaunch: false,
        }))
        loadTab(id, session.tabs[0].id)
        return id
      },

      duplicateAccount: (accountId) => {
        const state = get()
        const original = state.accounts.find((item) => item.id === accountId)
        if (!original) return
        const copy = accountCopy(original, state.accounts, newId('acc'))
        const session = newSession(copy.id, copy.homeUrl, getSite(copy.siteId).name, false)
        set((current) => ({
          accounts: insertAccountAfter(current.accounts, accountId, copy),
          sessions: { ...current.sessions, [copy.id]: session },
          activeAccountId: copy.id,
        }))
        loadTab(copy.id, session.tabs[0].id)
      },

      updateAccount: (accountId, patch) =>
        set((state) => ({
          accounts: state.accounts.map((account) =>
            account.id === accountId
              ? { ...account, ...patch, siteId: patch.homeUrl ? detectSiteId(patch.homeUrl) : account.siteId }
              : account,
          ),
        })),

      deleteAccount: (accountId) => {
        const state = get()
        const order = orderedAccounts(state)
        const index = order.findIndex((account) => account.id === accountId)
        const fallback = order[index + 1] ?? order[index - 1]
        services.engine.deleteAccountData(accountId)
        const sessions = { ...state.sessions }
        delete sessions[accountId]
        set({
          accounts: state.accounts.filter((account) => account.id !== accountId),
          sessions,
          activeAccountId: state.activeAccountId === accountId ? (fallback?.id ?? null) : state.activeAccountId,
        })
        if (state.activeAccountId === accountId && fallback && sessions[fallback.id]?.sleeping) wake(fallback.id)
      },

      moveAccount: (accountId, delta) => set((state) => ({ accounts: moveAccountWithinGroup(state.accounts, accountId, delta) })),

      moveAccountToGroup: (accountId, groupId) => set((state) => ({ accounts: moveAccountToGroup(state.accounts, accountId, groupId) })),

      addGroup: (name) => {
        const id = newId('grp')
        set((state) => ({ groups: [...state.groups, { id, name: name.trim() || 'New group', collapsed: false }] }))
        return id
      },

      renameGroup: (groupId, name) =>
        set((state) => ({
          groups: state.groups.map((group) => (group.id === groupId && name.trim() ? { ...group, name: name.trim() } : group)),
        })),

      toggleGroup: (groupId) =>
        set((state) => ({
          groups: state.groups.map((group) => (group.id === groupId ? { ...group, collapsed: !group.collapsed } : group)),
        })),

      moveGroup: (groupId, delta) =>
        set((state) => ({
          groups: moveItem(
            state.groups,
            state.groups.findIndex((group) => group.id === groupId),
            delta,
          ),
        })),

      deleteGroup: (groupId, mode) => {
        const state = get()
        const result = deleteGroupPure(state.groups, state.accounts, groupId, mode)
        result.removedAccountIds.forEach((id) => services.engine.deleteAccountData(id))
        const sessions = { ...state.sessions }
        result.removedAccountIds.forEach((id) => delete sessions[id])
        const activeRemoved = state.activeAccountId !== null && result.removedAccountIds.includes(state.activeAccountId)
        const nextActive = activeRemoved ? (orderedAccounts(result)[0]?.id ?? null) : state.activeAccountId
        set({ groups: result.groups, accounts: result.accounts, sessions, activeAccountId: nextActive })
        if (activeRemoved && nextActive && sessions[nextActive]?.sleeping) wake(nextActive)
      },

      sleepAccount: (accountId) => {
        const state = get()
        const account = state.accounts.find((item) => item.id === accountId)
        if (!account || state.activeAccountId === accountId || state.sessions[accountId]?.sleeping) return
        services.engine.sleepAccount(accountId)
        set((current) =>
          withSession(current, accountId, (session) => ({
            ...session,
            sleeping: true,
            waking: false,
            tabs: session.tabs.map((tab) => ({ ...tab, audible: false })),
          })),
        )
      },

      sleepIdleAccounts: (now) => {
        const state = get()
        const minutes = state.settings.sleepAfterMinutes
        if (minutes <= 0) return
        for (const account of state.accounts) {
          const session = state.sessions[account.id]
          if (!session || session.sleeping || account.neverSleep || account.id === state.activeAccountId) continue
          if (now - session.lastActiveAt >= minutes * 60_000) get().sleepAccount(account.id)
        }
      },

      sleepAllBackground: () => {
        const state = get()
        state.accounts.filter((account) => !account.neverSleep).forEach((account) => get().sleepAccount(account.id))
      },

      markRead: (accountId) => set((state) => withSession(state, accountId, (session) => ({ ...session, unread: 0, activity: false }))),
      // Simulated websites keep no data: clearing always succeeds.
      clearAccountData: () => Promise.resolve(true),

      simulateNotification: () => {
        const state = get()
        const candidates = state.accounts.filter((account) => account.id !== state.activeAccountId && account.notifications !== 'off')
        const target = candidates[Math.floor(Math.random() * candidates.length)]
        if (target) set((current) => withSession(current, target.id, (session) => ({ ...session, unread: session.unread + 1 })))
      },

      updateSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),

      importConfig: (config) => {
        removeDataExcept(new Set(config.accounts.map((account) => account.id)))
        const keep = get().activeAccountId
        set({ ...snapshotFromConfig(config, keep), firstLaunch: false })
        const state = get()
        const active = state.activeAccountId
        const tabId = active ? state.sessions[active]?.activeTabId : null
        if (active && tabId) loadTab(active, tabId)
      },

      loadSample: (dataset) => {
        const sample = createWorkspace(dataset)
        removeDataExcept(new Set(sample.accounts.map((account) => account.id)))
        set({ ...sample, firstLaunch: false })
      },

      resetToFirstLaunch: () => {
        removeDataExcept(new Set())
        services.config.clear()
        set({ ...emptySnapshot(DEFAULT_SETTINGS), firstLaunch: true })
      },
    }
  })

  /** Saves configuration whenever it changes (never session data). */
  useMock.subscribe((state, previous) => {
    if (state.firstLaunch || !persistEnabled) return
    if (
      state.groups === previous.groups &&
      state.accounts === previous.accounts &&
      state.settings === previous.settings &&
      state.activeAccountId === previous.activeAccountId &&
      !previous.firstLaunch
    ) {
      return
    }
    services.config.save({
      config: { groups: state.groups, accounts: state.accounts, settings: state.settings },
      lastAccountId: state.activeAccountId,
    })
  })

  // Loads the start-up account's page once at launch (the others are asleep).
  const state = useMock.getState()
  const active = state.activeAccountId
  const session = active ? state.sessions[active] : undefined
  const tab = session?.tabs.find((item) => item.id === session.activeTabId)
  if (active && tab?.state === 'loading') state.reload(active, tab.id)

  return useMock
}
