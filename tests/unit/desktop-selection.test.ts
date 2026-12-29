import { expect, it, vi } from 'vitest'
import type { AppState, CommandName, CommandPayload, CommandResult, ZeBridge } from '@core/ipc/contract'
import { NO_SIGN_IN_CHECK } from '@core/domain/sign-in'
import { DEFAULT_SETTINGS } from '@core/domain/types'
import { createDesktopWorkspaceStore } from '@/platform/desktop-workspace-store'

it('does not roll account or tab selection back and forth while older main-process pushes arrive', async () => {
  const initial: AppState = {
    revision: 1,
    configRevision: 1,
    config: { accounts: [], groups: [], settings: DEFAULT_SETTINGS },
    runtime: {
      activeAccountId: 'a',
      blockedCount: 0,
      firstLaunch: false,
      sessions: {
        a: {
          accountId: 'a',
          activeTabId: 'first',
          tabs: [],
          closedTabs: [],
          sleeping: false,
          waking: false,
          unread: 0,
          activity: false,
          lastActiveAt: 0,
        },
      },
    },
    downloads: [],
    prompts: [],
    permissions: [],
    find: null,
    zoomPercent: 100,
    fullscreen: false,
    adblock: { status: 'off', listsUpdatedAt: null },
    app: { version: '0.2.0-dev', electron: '', chrome: '', dataDir: '', portable: false },
    notificationStatus: { supported: true, windowsRegistered: false },
    updates: { status: 'idle', canInstall: false },
    logins: [],
    loginFormTabs: [],
    signInCheck: NO_SIGN_IN_CHECK,
  }
  let publish: (state: AppState) => void = () => {}
  const calls = vi.fn<(name: CommandName, payload: unknown) => void>()
  function invoke<C extends CommandName>(name: C, payload: CommandPayload<C>): Promise<CommandResult<C>>
  function invoke(name: CommandName, payload: unknown): Promise<unknown> {
    calls(name, payload)
    if (name === 'state:get') return Promise.resolve(initial)
    if (name === 'account:select' || name === 'tab:select') return Promise.resolve()
    return Promise.reject(new Error('Unsupported test command.'))
  }
  const bridge: ZeBridge = {
    invoke,
    onState: (listener) => {
      publish = listener
      return () => {}
    },
    onIntent: () => () => {},
    onNotice: () => () => {},
    onSnapshot: () => () => {},
  }
  const store = createDesktopWorkspaceStore(bridge)
  await Promise.resolve()
  store.getState().selectAccount('b')
  expect(calls).toHaveBeenLastCalledWith('account:select', { accountId: 'b' })
  // No optimistic A -> B -> A transition that would close a find bar while B is being selected.
  expect(store.getState().activeAccountId).toBe('a')
  publish({ ...initial, revision: 2 })
  expect(store.getState().activeAccountId).toBe('a')
  publish({ ...initial, revision: 3, runtime: { ...initial.runtime, activeAccountId: 'b' } })
  expect(store.getState().activeAccountId).toBe('b')
  publish({ ...initial, revision: 2 })
  expect(store.getState().activeAccountId).toBe('b')
  store.getState().selectTab('a', 'second')
  expect(store.getState().sessions.a.activeTabId).toBe('first')
})
