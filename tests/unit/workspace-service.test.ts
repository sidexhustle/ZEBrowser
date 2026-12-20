import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Account, type TabId } from '@core/domain/types'
import { unreadFromTitle } from '@modules/notifications/unread'
import type { AccountActivity, BrowserEngine, TabSeed, TabWindowOptions, WorkspaceRecord } from '@modules/workspace/ports'
import { WorkspaceError, WorkspaceService } from '@modules/workspace/workspace-service'

/** Records what the service asks of the browser engine. */
class FakeEngine implements BrowserEngine {
  created: { accountId: string; tab: TabSeed }[] = []
  closed: TabId[] = []
  shown: (TabId | null)[] = []
  navigated: { tabId: TabId; url: string }[] = []
  discarded: string[] = []
  deleted: string[] = []
  cleared: { accountId: string; scope: string }[] = []
  reloaded: TabId[] = []
  busy = new Map<string, Partial<AccountActivity>>()
  /** Tabs shown in their own window (and the options they were opened with). */
  windows = new Map<TabId, { accountId: string; options: TabWindowOptions }>()
  windowsClosed: TabId[] = []
  failOpeningWindows = false

  createTab(accountId: string, tab: TabSeed) {
    this.created.push({ accountId, tab })
  }
  closeTab(tabId: TabId) {
    this.closed.push(tabId)
  }
  navigate(tabId: TabId, url: string) {
    this.navigated.push({ tabId, url })
  }
  goBack() {}
  goForward() {}
  reload(tabId: TabId) {
    this.reloaded.push(tabId)
  }
  stop() {}
  showTab(tabId: TabId | null) {
    this.shown.push(tabId)
  }
  openTabWindow(accountId: string, tabId: TabId, options: TabWindowOptions) {
    if (this.failOpeningWindows) throw new Error('window could not be created')
    this.windows.set(tabId, { accountId, options })
  }
  closeTabWindow(tabId: TabId) {
    this.windows.delete(tabId)
    this.windowsClosed.push(tabId)
  }
  discardAccount(accountId: string) {
    this.discarded.push(accountId)
    for (const [tabId, window] of this.windows) if (window.accountId === accountId) this.windows.delete(tabId)
  }
  deleteAccountData(accountId: string) {
    this.deleted.push(accountId)
  }
  clearAccountData(accountId: string, scope: string) {
    this.cleared.push({ accountId, scope })
    return Promise.resolve()
  }
  activity(accountId: string): AccountActivity {
    const tabWindows = [...this.windows.values()].some((window) => window.accountId === accountId)
    return { audible: false, capturing: false, downloading: false, popups: false, tabWindows, ...this.busy.get(accountId) }
  }
  get lastShown() {
    return this.shown[this.shown.length - 1]
  }
}

const account = (id: string, groupId: string, name: string, extra: Partial<Account> = {}): Account => ({
  id,
  groupId,
  siteId: 'custom:example.com',
  name,
  homeUrl: `https://example.com/${id}`,
  color: 'blue',
  avatar: { kind: 'initials' },
  neverSleep: false,
  notifications: 'all',
  ...extra,
})

function setup(record: Partial<WorkspaceRecord> = {}) {
  const engine = new FakeEngine()
  const saved: WorkspaceRecord[] = []
  let now = 1_000_000
  let counter = 0
  const initial: WorkspaceRecord = {
    groups: [{ id: 'g1', name: 'Social', collapsed: false }],
    accounts: [account('a1', 'g1', 'Alpha'), account('a2', 'g1', 'Beta'), account('a3', 'g1', 'Gamma')],
    settings: { ...DEFAULT_SETTINGS },
    lastAccountId: 'a2',
    tabs: {},
    initialized: true,
    ...record,
  }
  const service = new WorkspaceService({
    initial,
    engine,
    repository: { save: (value) => saved.push(structuredClone(value)) },
    clock: { now: () => now },
    newId: (prefix) => `${prefix}-${++counter}`,
  })
  return {
    service,
    engine,
    saved,
    advance: (ms: number) => {
      now += ms
    },
    session: (id: string) => service.getRuntime().sessions[id],
  }
}

describe('WorkspaceService', () => {
  it('loads only the start-up account at launch (lazy loading)', () => {
    const { service, engine, session } = setup()
    service.start()
    expect(engine.created.map((item) => item.accountId)).toEqual(['a2'])
    expect(session('a1').sleeping).toBe(true)
    expect(session('a2').sleeping).toBe(false)
    expect(engine.lastShown).toBe(session('a2').activeTabId)
  })

  it('starts with the first account when configured', () => {
    const { service, engine } = setup({ settings: { ...DEFAULT_SETTINGS, startup: 'first-account' } })
    service.start()
    expect(engine.created.map((item) => item.accountId)).toEqual(['a1'])
  })

  it('switches with one click: wakes a sleeping account once, then only shows its page', () => {
    const { service, engine, session } = setup()
    service.start()
    service.selectAccount('a1')
    expect(engine.created.map((item) => item.accountId)).toEqual(['a2', 'a1'])
    const tabA1 = session('a1').activeTabId
    expect(engine.lastShown).toBe(tabA1)

    service.selectAccount('a2')
    service.selectAccount('a1')
    // Already loaded pages are shown again, never recreated or reloaded.
    expect(engine.created).toHaveLength(2)
    expect(engine.lastShown).toBe(tabA1)
    expect(service.getRuntime().activeAccountId).toBe('a1')
  })

  it('restores saved tabs without loading them and loads only the active tab on wake', () => {
    const { service, engine, session } = setup({
      tabs: {
        a1: {
          tabs: [
            { id: 't1', url: 'https://example.com/1', title: 'One' },
            { id: 't2', url: 'https://example.com/2', title: 'Two' },
          ],
          activeTabId: 't2',
        },
      },
    })
    service.start()
    service.selectAccount('a1')
    expect(session('a1').tabs.map((tab) => tab.id)).toEqual(['t1', 't2'])
    expect(engine.created.filter((item) => item.accountId === 'a1').map((item) => item.tab.id)).toEqual(['t2'])
    service.selectTab('a1', 't1')
    expect(engine.created.filter((item) => item.accountId === 'a1').map((item) => item.tab.id)).toEqual(['t2', 't1'])
  })

  it('adds an account with a valid address, creating a default group when none exists', () => {
    const { service, engine } = setup({ groups: [], accounts: [], lastAccountId: null, initialized: false })
    expect(service.getRuntime().firstLaunch).toBe(true)
    const id = service.addAccount({
      groupId: '',
      name: '  Work  ',
      homeUrl: 'linkedin.com',
      color: 'teal',
      avatar: { kind: 'initials' },
      neverSleep: false,
      notifications: 'all',
    })
    const config = service.getConfig()
    expect(config.groups).toHaveLength(1)
    expect(config.accounts[0]).toMatchObject({
      id,
      name: 'Work',
      homeUrl: 'https://linkedin.com/',
      siteId: 'linkedin',
      groupId: config.groups[0].id,
    })
    expect(service.getRuntime()).toMatchObject({ activeAccountId: id, firstLaunch: false })
    expect(engine.created.at(-1)?.tab.url).toBe('https://linkedin.com/')
    expect(() => service.addAccount({ ...config.accounts[0], homeUrl: 'not a url' })).toThrow(WorkspaceError)
  })

  it('duplicates an account directly below it: same website and options, own name and colour, a new session', () => {
    const { service, engine, saved, session } = setup({
      accounts: [
        account('a1', 'g1', 'Alpha', {
          avatar: { kind: 'initials', text: 'AL' },
          icon: 'mail',
          neverSleep: true,
          notifications: 'badge-only',
        }),
        account('a2', 'g1', 'Beta', { color: 'indigo' }),
        account('a3', 'g1', 'Gamma', { color: 'violet' }),
      ],
      tabs: { a1: { tabs: [{ id: 't1', url: 'https://example.com/a1/inbox', title: 'Inbox' }], activeTabId: 't1' } },
    })
    service.start()
    const original = service.getConfig().accounts[0]
    const id = service.duplicateAccount('a1')

    const accounts = service.getConfig().accounts
    expect(accounts.map((item) => item.id)).toEqual(['a1', id, 'a2', 'a3'])
    // Blue, indigo and violet are taken in the group: the next free colour after blue is pink.
    expect(accounts[1]).toEqual({ ...original, id, name: 'Alpha (copy)', color: 'pink' })
    expect(accounts[0]).toEqual(original)
    // A new session with only the home page, active and loaded; the sleeping original is not woken.
    expect(session(id).tabs.map((tab) => tab.url)).toEqual(['https://example.com/a1'])
    expect(service.getRuntime().activeAccountId).toBe(id)
    expect(engine.created.at(-1)).toMatchObject({ accountId: id, tab: { url: 'https://example.com/a1' } })
    expect(engine.created.some((item) => item.accountId === 'a1')).toBe(false)
    expect(session('a1')).toMatchObject({ sleeping: true, activeTabId: 't1' })
    service.saveIfDirty()
    expect(saved.at(-1)?.accounts.map((item) => item.id)).toEqual(['a1', id, 'a2', 'a3'])

    // Duplicating again: the next free name and colour, again directly below the original.
    const second = service.duplicateAccount('a1')
    expect(service.getConfig().accounts.map((item) => [item.name, item.color])).toEqual([
      ['Alpha', 'blue'],
      ['Alpha (copy 2)', 'slate'],
      ['Alpha (copy)', 'pink'],
      ['Beta', 'indigo'],
      ['Gamma', 'violet'],
    ])
    expect(service.getRuntime().activeAccountId).toBe(second)
    expect(() => service.duplicateAccount('missing')).toThrow(WorkspaceError)
  })

  it('clears one account’s website data: the cache keeps pages, signing out reloads only its open pages', async () => {
    const { service, engine, session } = setup()
    service.start()
    service.selectAccount('a1')
    const pageA1 = session('a1').activeTabId!
    const pageA2 = session('a2').activeTabId!

    await service.clearAccountData('a1', 'cache')
    expect(engine.cleared).toEqual([{ accountId: 'a1', scope: 'cache' }])
    expect(engine.reloaded).toEqual([])

    await service.clearAccountData('a1', 'everything')
    expect(engine.cleared.at(-1)).toEqual({ accountId: 'a1', scope: 'everything' })
    expect(engine.reloaded).toEqual([pageA1])
    expect(engine.reloaded).not.toContain(pageA2)
    expect(service.getConfig().accounts.map((account) => account.id)).toEqual(['a1', 'a2', 'a3'])

    // A sleeping account has no pages to reload; its data is still cleared.
    await service.clearAccountData('a3', 'everything')
    expect(engine.cleared.at(-1)).toEqual({ accountId: 'a3', scope: 'everything' })
    expect(engine.reloaded).toEqual([pageA1])
    await expect(service.clearAccountData('missing', 'cache')).rejects.toBeInstanceOf(WorkspaceError)
  })

  it('deletes an account: closes its pages, deletes its login data and activates a neighbour', () => {
    const { service, engine } = setup()
    service.start()
    service.deleteAccount('a2')
    expect(engine.discarded).toContain('a2')
    expect(engine.deleted).toEqual(['a2'])
    expect(service.getConfig().accounts.map((item) => item.id)).toEqual(['a1', 'a3'])
    expect(service.getRuntime().activeAccountId).toBe('a3')
  })

  it('deleting a group can move its accounts or delete them with their data', () => {
    const { service, engine } = setup({
      groups: [
        { id: 'g1', name: 'Social', collapsed: false },
        { id: 'g2', name: 'Forum', collapsed: false },
      ],
      accounts: [account('a1', 'g1', 'Alpha'), account('a2', 'g2', 'Beta')],
    })
    service.start()
    service.deleteGroup('g2', { kind: 'move-accounts', targetGroupId: 'g1' })
    expect(service.getConfig().accounts.map((item) => [item.id, item.groupId])).toEqual([
      ['a1', 'g1'],
      ['a2', 'g1'],
    ])
    service.addGroup('Temp')
    const temp = service.getConfig().groups[1].id
    service.moveAccountToGroup('a1', temp)
    service.deleteGroup(temp, { kind: 'delete-accounts' })
    expect(engine.deleted).toEqual(['a1'])
    expect(service.getConfig().accounts.map((item) => item.id)).toEqual(['a2'])
  })

  it('pages opening links create tabs in the same account, next to the opener', () => {
    const { service, session } = setup()
    service.start()
    const opener = session('a2').activeTabId!
    service.openTab('a2', 'https://example.com/second')
    service.selectTab('a2', opener)
    service.tabOpenedByPage(opener, { id: 'popup-tab', url: 'https://example.com/link', title: 'Link' }, true)
    expect(session('a2').tabs.map((tab) => tab.id)).toEqual([opener, 'popup-tab', expect.any(String)])
    expect(session('a2').activeTabId).toBe(opener)
    service.tabOpenedByPage(opener, { id: 'fg-tab', url: 'https://example.com/fg', title: 'Fg' }, false)
    expect(session('a2').activeTabId).toBe('fg-tab')
  })

  it('reopens closed tabs, including the last real address of a tab showing an invalid address', () => {
    const { service, session, engine } = setup()
    service.start()
    const tabId = session('a2').activeTabId!
    service.navigate('a2', tabId, 'this is not an address')
    expect(session('a2').tabs[0].state).toBe('invalid-url')
    service.closeTab('a2', tabId)
    expect(engine.closed).toContain(tabId)
    expect(session('a2').tabs).toHaveLength(0)
    service.reopenClosedTab('a2')
    expect(session('a2').tabs[0].url).toBe('https://example.com/a2')
  })

  it('derives unread counts from page titles and respects "mark as read" and notification settings', () => {
    expect(unreadFromTitle('(3) Messages')).toBe(3)
    expect(unreadFromTitle('[12] Inbox')).toBe(12)
    expect(unreadFromTitle('Messages')).toBe(0)
    const { service, session } = setup({ accounts: [account('a1', 'g1', 'Alpha'), account('a2', 'g1', 'Beta', { notifications: 'off' })] })
    service.start()
    service.selectAccount('a1')
    const tab = session('a1').activeTabId!
    service.tabChanged(tab, { title: '(2) Feed' })
    expect(session('a1').unread).toBe(2)
    service.markRead('a1')
    expect(session('a1').unread).toBe(0)
    service.tabChanged(tab, { title: '(2) Feed' })
    expect(session('a1').unread).toBe(0)
    service.tabChanged(tab, { title: '(5) Feed' })
    expect(session('a1').unread).toBe(5)
    service.selectAccount('a2')
    service.tabChanged(session('a2').activeTabId!, { title: '(9) Muted site' })
    expect(session('a2').unread).toBe(0)
  })

  it('puts idle background accounts to sleep, except active, never-sleep and busy ones', () => {
    const { service, engine, advance, session } = setup({
      accounts: [
        account('a1', 'g1', 'Alpha'),
        account('a2', 'g1', 'Beta'),
        account('a3', 'g1', 'Gamma', { neverSleep: true }),
        account('a4', 'g1', 'Delta'),
      ],
      lastAccountId: 'a1',
    })
    service.start()
    for (const id of ['a2', 'a3', 'a4', 'a1']) service.selectAccount(id)
    engine.busy.set('a4', { audible: true })
    advance(14 * 60_000)
    expect(service.sleepIdleAccounts()).toEqual([])
    advance(2 * 60_000)
    expect(service.sleepIdleAccounts()).toEqual(['a2'])
    expect(session('a2').sleeping).toBe(true)
    expect(session('a1').sleeping).toBe(false)
    expect(session('a3').sleeping).toBe(false)
    expect(session('a4').sleeping).toBe(false)
    engine.busy.delete('a4')
    expect(service.sleepIdleAccounts()).toEqual(['a4'])
  })

  it('import keeps the login session of accounts that already exist and removes the others', () => {
    const { service, engine } = setup()
    service.start()
    const config = service.getConfig()
    service.importConfig({
      groups: config.groups,
      accounts: [config.accounts[1], account('new', 'g1', 'New one')],
      settings: { ...config.settings, theme: 'light' },
    })
    expect(engine.deleted.sort()).toEqual(['a1', 'a3'])
    expect(service.getConfig().accounts.map((item) => item.id)).toEqual(['a2', 'new'])
    expect(service.getRuntime().activeAccountId).toBe('a2')
    expect(service.getSettings().theme).toBe('light')
  })

  it('saves only when something changed, including open tabs and the last account', () => {
    const { service, saved } = setup()
    service.start()
    service.saveIfDirty()
    expect(saved).toHaveLength(0)
    service.selectAccount('a3')
    service.openTab('a3', 'https://example.com/extra')
    service.saveIfDirty()
    expect(saved).toHaveLength(1)
    expect(saved[0].lastAccountId).toBe('a3')
    expect(saved[0].tabs.a3.tabs.map((tab) => tab.url)).toEqual(['https://example.com/a3', 'https://example.com/extra'])
    service.saveIfDirty()
    expect(saved).toHaveLength(1)
  })

  describe('tab windows', () => {
    const threeTabs = {
      tabs: {
        a2: {
          tabs: [
            { id: 't1', url: 'https://example.com/1', title: 'One' },
            { id: 't2', url: 'https://example.com/2', title: 'Two' },
            { id: 't3', url: 'https://example.com/3', title: 'Three' },
          ],
          activeTabId: 't2',
        },
      },
    }

    it('moves a tab into its own window; the main window shows the next tab, never the moved one', () => {
      const { service, engine, session } = setup(threeTabs)
      service.start()
      service.openTabWindow('a2', 't2')
      expect(engine.windows.get('t2')).toEqual({ accountId: 'a2', options: {} })
      expect(session('a2').tabs.find((tab) => tab.id === 't2')?.detached).toBe(true)
      // The nearest tab to the right becomes active; the moved page is not shown in the main window.
      expect(session('a2').activeTabId).toBe('t3')
      expect(engine.lastShown).toBe('t3')
      service.selectTab('a2', 't2')
      expect(engine.lastShown).toBeNull()
      // Still one page for the moved tab: moving does not reload or recreate it.
      expect(engine.created.filter((item) => item.tab.id === 't2')).toHaveLength(1)
    })

    it('keeps an only tab selected (the main window explains where it is)', () => {
      const { service, engine, session } = setup()
      service.start()
      const only = session('a2').activeTabId!
      service.openTabWindow('a2', only)
      expect(session('a2').activeTabId).toBe(only)
      expect(engine.lastShown).toBeNull()
      expect(service.isInTabWindow(only)).toBe(true)
    })

    it('a closed tab window returns the page without switching accounts; it is not put to sleep at once', () => {
      const { service, engine, session, advance } = setup(threeTabs)
      service.start()
      service.openTabWindow('a2', 't2')
      service.selectAccount('a1')
      advance(60 * 60_000)
      service.tabWindowClosed('t2')
      expect(session('a2').tabs.find((tab) => tab.id === 't2')?.detached).toBeUndefined()
      expect(service.getRuntime().activeAccountId).toBe('a1')
      expect(service.sleepIdleAccounts()).toEqual([])
      // Selected again later, the returned page shows in the main window.
      service.selectAccount('a2')
      service.selectTab('a2', 't2')
      expect(engine.lastShown).toBe('t2')
    })

    it('"Move back to main window" shows the account and tab in the main window', () => {
      const { service, engine } = setup(threeTabs)
      service.start()
      service.openTabWindow('a2', 't2')
      service.selectAccount('a1')
      service.returnTabToMainWindow('a2', 't2')
      expect(engine.windowsClosed).toEqual(['t2'])
      expect(service.getRuntime().activeAccountId).toBe('a2')
      expect(engine.lastShown).toBe('t2')
      expect(service.isInTabWindow('t2')).toBe(false)
    })

    it('restores tab windows after a restart in one change, loading only those tabs of a sleeping account', () => {
      const { service, engine, session } = setup({
        tabs: {
          a1: {
            tabs: [
              { id: 'x1', url: 'https://example.com/x1', title: 'X1' },
              { id: 'x2', url: 'https://example.com/x2', title: 'X2' },
            ],
            activeTabId: 'x1',
          },
        },
      })
      let changes = 0
      service.onChange(() => (changes += 1))
      const placement = { x: 2000, y: 100, width: 900, height: 700, maximized: true }
      const problems = service.restoreTabWindows([
        { accountId: 'a1', tabId: 'x2', placement },
        { accountId: 'a1', tabId: 'gone', placement },
        { accountId: 'a3', tabId: 'x1', placement },
      ])
      expect(problems).toEqual([])
      expect(changes).toBe(1)
      expect(engine.windows.get('x2')).toEqual({ accountId: 'a1', options: { placement, background: true } })
      expect(engine.windows.has('x1')).toBe(false)
      expect(engine.created.map((item) => item.tab.id)).toEqual(['x2'])
      expect(session('a1').sleeping).toBe(false)
      service.start()
      expect(engine.created.map((item) => item.tab.id)).toEqual(['x2', session('a2').activeTabId])
    })

    it('nothing changes when the window cannot be opened, and invalid addresses cannot be moved', () => {
      const { service, engine, session } = setup(threeTabs)
      service.start()
      engine.failOpeningWindows = true
      expect(() => service.openTabWindow('a2', 't2')).toThrow('window could not be created')
      expect(session('a2').tabs.find((tab) => tab.id === 't2')?.detached).toBeUndefined()
      expect(session('a2').activeTabId).toBe('t2')
      engine.failOpeningWindows = false
      service.navigate('a2', 't1', 'not an address')
      expect(() => service.openTabWindow('a2', 't1')).toThrow(WorkspaceError)
      expect(engine.windows.size).toBe(0)
    })

    it('accounts with a tab window stay awake; explicit sleep, closing the tab or deleting closes the window', () => {
      const { service, engine, session, advance } = setup(threeTabs)
      service.start()
      service.openTabWindow('a2', 't2')
      service.selectAccount('a1')
      advance(60 * 60_000)
      expect(service.sleepIdleAccounts()).toEqual([])
      service.sleepAllBackground()
      expect(session('a2').sleeping).toBe(false)
      expect(engine.windows.has('t2')).toBe(true)

      service.sleepAccount('a2')
      expect(session('a2').sleeping).toBe(true)
      expect(engine.windows.size).toBe(0)
      expect(session('a2').tabs.some((tab) => tab.detached)).toBe(false)

      service.selectAccount('a2')
      service.openTabWindow('a2', 't3')
      service.closeTab('a2', 't3')
      expect(engine.closed).toContain('t3')
      service.openTabWindow('a2', 't1')
      service.selectAccount('a1')
      service.deleteAccount('a2')
      expect(engine.discarded).toContain('a2')
      expect(engine.windows.size).toBe(0)
    })

    it('a link opened in a new tab from a tab window opens in the main window and shows there', () => {
      const { service, engine } = setup(threeTabs)
      service.start()
      service.openTabWindow('a2', 't2')
      service.selectAccount('a1')
      service.tabOpenedByPage('t2', { id: 'fresh', url: 'https://example.com/fresh', title: 'Fresh' }, false)
      expect(service.getRuntime().activeAccountId).toBe('a2')
      expect(engine.lastShown).toBe('fresh')
      // Background tabs (Ctrl+click) do not switch the main window.
      service.selectAccount('a1')
      service.tabOpenedByPage('t2', { id: 'quiet', url: 'https://example.com/quiet', title: 'Quiet' }, true)
      expect(service.getRuntime().activeAccountId).toBe('a1')
    })
  })
})
