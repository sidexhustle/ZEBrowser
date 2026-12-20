import { getSite } from '@core/domain/sites'
import type { WorkspaceConfig } from '@core/domain/types'
import { createTab, type MockSession, type MockSnapshot } from './mock-navigation'

export function homeTabId(accountId: string): string {
  return `${accountId}~home`
}

export function newSession(accountId: string, homeUrl: string, title: string, sleeping: boolean): MockSession {
  const tab = createTab(homeTabId(accountId), { url: homeUrl, title }, sleeping ? 'ready' : 'loading')
  return {
    accountId,
    sleeping,
    waking: false,
    tabs: [tab],
    activeTabId: tab.id,
    closedTabs: [],
    unread: 0,
    activity: false,
    lastActiveAt: Date.now(),
  }
}

/**
 * Runtime state after (re)starting the app from saved configuration: every account opens
 * its home page; all accounts sleep except the start-up account (fast start, low memory).
 */
export function snapshotFromConfig(config: WorkspaceConfig, lastAccountId: string | null): MockSnapshot {
  const ordered = config.groups.flatMap((group) => config.accounts.filter((account) => account.groupId === group.id))
  const remembered = config.settings.startup === 'last-account' ? ordered.find((account) => account.id === lastAccountId) : undefined
  const active = remembered ?? ordered[0]
  const sessions: Record<string, MockSession> = {}
  for (const account of config.accounts) {
    sessions[account.id] = newSession(account.id, account.homeUrl, getSite(account.siteId).name, account.id !== active?.id)
  }
  return { ...config, sessions, activeAccountId: active?.id ?? null, blockedCount: 0 }
}

export function emptySnapshot(settings: WorkspaceConfig['settings']): MockSnapshot {
  return { groups: [], accounts: [], settings, sessions: {}, activeAccountId: null, blockedCount: 0 }
}
