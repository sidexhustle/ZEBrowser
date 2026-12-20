import type { AccountId, AccountSession, BrowserTab, PageState, TabId, WorkspaceSnapshot } from '@core/domain/types'

/** Simulated browsing history of a mock tab (the desktop app uses Chromium's real history). */
export interface HistoryEntry {
  url: string
  title: string
}

export interface MockTab extends BrowserTab {
  history: HistoryEntry[]
  historyIndex: number
  scrollTop: number
}

export interface MockSession extends Omit<AccountSession, 'tabs' | 'closedTabs'> {
  tabs: MockTab[]
  closedTabs: MockTab[]
}

export interface MockSnapshot extends Omit<WorkspaceSnapshot, 'sessions'> {
  sessions: Record<AccountId, MockSession>
}

function withHistoryFlags(tab: MockTab): MockTab {
  return { ...tab, canGoBack: tab.historyIndex > 0, canGoForward: tab.historyIndex < tab.history.length - 1 }
}

export function createTab(id: TabId, entry: HistoryEntry, state: PageState = 'ready'): MockTab {
  return withHistoryFlags({
    id,
    url: entry.url,
    title: entry.title,
    history: [entry],
    historyIndex: 0,
    scrollTop: 0,
    state,
    audible: false,
    canGoBack: false,
    canGoForward: false,
    favicon: null,
  })
}

/** Navigates within a tab: drops forward history and appends the new entry. */
export function pushHistory(tab: MockTab, entry: HistoryEntry, state: PageState): MockTab {
  const history = [...tab.history.slice(0, tab.historyIndex + 1), entry]
  return withHistoryFlags({
    ...tab,
    url: entry.url,
    title: entry.title,
    history,
    historyIndex: history.length - 1,
    scrollTop: 0,
    state,
    audible: false,
  })
}

export function moveInHistory(tab: MockTab, delta: number): MockTab {
  const index = Math.min(tab.history.length - 1, Math.max(0, tab.historyIndex + delta))
  if (index === tab.historyIndex) return tab
  const entry = tab.history[index]
  return withHistoryFlags({
    ...tab,
    url: entry.url,
    title: entry.title,
    historyIndex: index,
    scrollTop: 0,
    state: 'loading',
    audible: false,
  })
}
