import { describe, expect, it } from 'vitest'
import { accountCopy, copyName, nextFreeColor } from '@core/domain/account-copy'
import { backupBookmarks, BACKUP_LIMITS, createBackup, parseBackup } from '@core/domain/backup'
import type { BookmarkNode } from '@core/domain/bookmarks'
import { splitNameForTruncation } from '@core/domain/identity'
import { insertAccountAfter } from '@core/domain/ordering'
import { normalizeSettings } from '@core/domain/settings'
import { currentSiteId, detectSiteId, getSite } from '@core/domain/sites'
import { ACCOUNT_COLORS, ACCOUNT_NAME_MAX, DEFAULT_SETTINGS, type Account, type WorkspaceConfig } from '@core/domain/types'
import {
  defaultTabWindowBounds,
  isTitleRowReachable,
  MAX_TAB_WINDOWS,
  parseSavedTabWindows,
  serializeTabWindows,
} from '@core/domain/window-placement'
import { isMainWindowOnly, isReservedInPage, matchShortcut } from '@core/shortcuts'
import { resolveDataRoot } from '@infra/platform/data-paths'

const config: WorkspaceConfig = {
  groups: [{ id: 'g-social', name: 'Social', collapsed: false }],
  accounts: [
    {
      id: 'acc-1',
      groupId: 'g-social',
      siteId: 'linkedin',
      name: 'Personal',
      homeUrl: 'https://linkedin.com/',
      color: 'blue',
      avatar: { kind: 'initials', text: 'P' },
      neverSleep: false,
      notifications: 'all',
    },
  ],
  settings: { ...DEFAULT_SETTINGS, theme: 'light', sidebarWidth: 300 },
}

describe('configuration backup format', () => {
  it('round-trips groups, accounts and settings and never contains session data', () => {
    const text = JSON.stringify(createBackup(config))
    const result = parseBackup(text)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.config).toEqual(config)
    // No session data, and no saved passwords unless they were included (then only encrypted).
    expect(text).not.toMatch(/"(cookies?|sessions?|tokens?|passwords?)"\s*:/iu)
  })

  it('carries bookmarks with icons, open tabs and website permissions, checked like everything the app keeps', () => {
    const icon =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR42mOQq7jznxLMMGrAqAGjBgwXAwBS3HEfXnXoBQAAAABJRU5ErkJggg=='
    const nodes: BookmarkNode[] = [
      { id: 'a', parentId: null, kind: 'link', title: 'Docs', url: 'https://docs.example/', icon, addedAt: 1 },
      { id: 'f', parentId: null, kind: 'folder', title: 'News', addedAt: 2 },
      { id: 'b', parentId: 'f', kind: 'link', title: 'Paper', url: 'https://news.example/', addedAt: 3 },
    ]
    const bookmarks = backupBookmarks(nodes)
    expect(bookmarks).toEqual([
      { title: 'Docs', url: 'https://docs.example/', icon, addedAt: 1 },
      { title: 'News', addedAt: 2, children: [{ title: 'Paper', url: 'https://news.example/', addedAt: 3 }] },
    ])
    const file = createBackup(config, new Date(0), undefined, {
      bookmarks: [...bookmarks, { title: 'Script', url: 'javascript:alert(1)' }],
      tabs: {
        'acc-1': {
          tabs: [
            { url: 'https://linkedin.com/feed', title: 'Feed' },
            { url: 'file:///C:/secret.txt', title: 'File' },
            { url: 'https://user:pw@linkedin.com/', title: 'With password' },
            { url: 'https://linkedin.com/jobs', title: 'Jobs' },
          ],
          active: 3,
        },
        'acc-unknown': { tabs: [{ url: 'https://example.com/', title: 'x' }], active: 0 },
      },
      permissions: [
        { accountId: 'acc-1', origin: 'https://meet.example', permission: 'media:video', allow: true },
        { accountId: 'acc-1', origin: 'https://meet.example', permission: 'media:video', allow: false },
        { accountId: 'acc-1', origin: 'https://meet.example/', permission: 'geolocation', allow: true },
        { accountId: 'acc-1', origin: 'http://meet.example', permission: 'geolocation', allow: true },
        { accountId: 'acc-1', origin: 'https://meet.example', permission: 'usb', allow: true },
        { accountId: 'acc-x', origin: 'https://meet.example', permission: 'notifications', allow: true },
      ],
    })
    const result = parseBackup(JSON.stringify(file))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.content.bookmarkCount).toBe(3)
    expect(result.content.bookmarks).toEqual([
      { kind: 'link', title: 'Docs', url: 'https://docs.example/', icon, addedAt: 1 },
      {
        kind: 'folder',
        title: 'News',
        addedAt: 2,
        toolbar: false,
        children: [{ kind: 'link', title: 'Paper', url: 'https://news.example/', addedAt: 3 }],
      },
    ])
    expect(result.content.tabs).toEqual({
      'acc-1': {
        tabs: [
          { url: 'https://linkedin.com/feed', title: 'Feed' },
          { url: 'https://linkedin.com/jobs', title: 'Jobs' },
        ],
        active: 1,
      },
    })
    expect(result.content.permissions).toEqual([
      { accountId: 'acc-1', origin: 'https://meet.example', permission: 'media:video', allow: true },
    ])
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        '1 bookmark(s) without a usable web address are skipped.',
        '2 open tab(s) in the file cannot be restored and are skipped.',
        '5 website permission answer(s) in the file cannot be restored and are skipped.',
      ]),
    )
  })

  it('reads files without bookmarks, tabs and permissions, and refuses bookmarks above the limits', () => {
    const plain = parseBackup(JSON.stringify(createBackup(config)))
    expect(plain.ok && plain.content).toEqual({ bookmarks: [], bookmarkCount: 0, tabs: {}, permissions: [] })
    let deep: unknown[] = [{ title: 'x', url: 'https://example.com/' }]
    for (let level = 0; level < 40; level += 1) deep = [{ title: `F${level}`, children: deep }]
    const tooDeep = parseBackup(JSON.stringify({ ...createBackup(config), bookmarks: deep }))
    expect(!tooDeep.ok && tooDeep.errors).toEqual(['The bookmarks in the file are nested more than 32 levels deep.'])
    const many = Array.from({ length: 10_001 }, (_, index) => ({ title: `${index}`, url: 'https://example.com/' }))
    const tooMany = parseBackup(JSON.stringify({ ...createBackup(config), bookmarks: many }))
    expect(!tooMany.ok && tooMany.errors[0]).toMatch(/more than 10,000/u)
    const damaged = parseBackup(JSON.stringify({ ...createBackup(config), bookmarks: 'all' }))
    expect(!damaged.ok && damaged.errors).toEqual(['The bookmarks in the file are damaged.'])
    const tabs = parseBackup(
      JSON.stringify({
        ...createBackup(config),
        tabs: {
          'acc-1': { tabs: Array.from({ length: 150 }, (_, index) => ({ url: `https://example.com/${index}`, title: '' })), active: 0 },
        },
      }),
    )
    expect(tabs.ok && tabs.content.tabs['acc-1'].tabs).toHaveLength(BACKUP_LIMITS.tabsPerAccount)
    expect(tabs.ok && tabs.content.tabs['acc-1'].tabs[0].title).toBe('example.com')
  })

  it('fills settings added after an older backup was written with defaults', () => {
    const older = createBackup(config) as unknown as { config: { settings: Record<string, unknown> } }
    delete older.config.settings.theme
    delete older.config.settings.sidebarWidth
    const result = parseBackup(JSON.stringify(older))
    expect(result.ok && result.config.settings).toMatchObject({ theme: 'dark', sidebarWidth: DEFAULT_SETTINGS.sidebarWidth })
  })

  it('normalises stored settings: unknown keys ignored, invalid values replaced', () => {
    expect(normalizeSettings({ adblock: 'yes', sleepAfterMinutes: -5, theme: 'purple', sidebarWidth: 5000, extra: 1 })).toEqual({
      ...DEFAULT_SETTINGS,
      sidebarWidth: 420,
    })
  })

  it('shows the bookmarks bar unless it was switched off', () => {
    expect(normalizeSettings({}).bookmarksBar).toBe(true)
    expect(normalizeSettings({ bookmarksBar: false }).bookmarksBar).toBe(false)
    expect(normalizeSettings({ bookmarksBar: 'no' }).bookmarksBar).toBe(true)
  })
})

describe('keyboard shortcuts', () => {
  const key = (value: string, modifiers: Partial<{ ctrl: boolean; alt: boolean; shift: boolean }> = {}) =>
    matchShortcut({ key: value, ctrl: false, alt: false, shift: false, meta: false, ...modifiers })

  it('maps keys to the same intents in the UI and in web pages', () => {
    expect(key('3', { alt: true })).toEqual({ type: 'account-index', index: 2 })
    expect(key('T', { ctrl: true, shift: true })).toEqual({ type: 'tab-reopen' })
    expect(key('t', { ctrl: true })).toEqual({ type: 'tab-new' })
    expect(key('9', { ctrl: true })).toEqual({ type: 'tab-index', index: -1 })
    expect(key('Tab', { ctrl: true, shift: true })).toEqual({ type: 'tab-step', delta: -1 })
    expect(key('ArrowLeft', { alt: true })).toEqual({ type: 'back' })
    expect(key('a')).toBeNull()
    expect(key('c', { ctrl: true })).toBeNull()
  })

  it('leaves Ctrl+K to websites while they have focus', () => {
    expect(isReservedInPage(key('k', { ctrl: true })!)).toBe(false)
    expect(isReservedInPage(key('w', { ctrl: true })!)).toBe(true)
  })

  it('has bookmark shortcuts that act only in the main window', () => {
    expect(key('d', { ctrl: true })).toEqual({ type: 'bookmark-page' })
    expect(key('B', { ctrl: true, shift: true })).toEqual({ type: 'toggle-bookmarks-bar' })
    expect(key('O', { ctrl: true, shift: true })).toEqual({ type: 'bookmark-manager' })
    expect(key('D', { ctrl: true, shift: true })).toBeNull()
    expect(isMainWindowOnly(key('d', { ctrl: true })!)).toBe(true)
    expect(isMainWindowOnly(key('t', { ctrl: true })!)).toBe(false)
  })
})

describe('data folder', () => {
  const base = { argv: [], env: {}, isPackaged: true, exePath: 'D:\\Tools\\ZE Browser\\app\\ZE Browser.exe', appPath: 'C:\\repo' }

  it('keeps personal data next to the portable app, separate from the program files', () => {
    expect(resolveDataRoot(base).root.replace(/\\/gu, '/')).toMatch(/ZE Browser\/data$/u)
    expect(resolveDataRoot(base).profile).toBe('portable')
  })

  it('uses a separate folder for development and honours explicit test folders', () => {
    expect(resolveDataRoot({ ...base, isPackaged: false }).root.replace(/\\/gu, '/')).toMatch(/repo\/\.local\/dev-data$/u)
    expect(resolveDataRoot({ ...base, env: { ZE_DATA_DIR: '/tmp/ze' } }).profile).toBe('custom')
    expect(resolveDataRoot({ ...base, argv: ['--data-dir=/tmp/x'], env: { ZE_DATA_DIR: '/tmp/ze' } }).root.replace(/\\/gu, '/')).toMatch(
      /\/tmp\/x$/u,
    )
  })
})

describe('tab window placement', () => {
  const screens = [
    { x: 0, y: 0, width: 1920, height: 1040 },
    { x: 1920, y: -200, width: 2560, height: 1400 },
  ]

  it('reuses a saved position only when the title row can be grabbed on a connected screen', () => {
    expect(isTitleRowReachable({ x: 2100, y: 0, width: 1200, height: 900 }, screens)).toBe(true)
    // Second screen disconnected: the same window would be unreachable.
    expect(isTitleRowReachable({ x: 2100, y: 0, width: 1200, height: 900 }, screens.slice(0, 1))).toBe(false)
    // Bottom corner visible, title row above the screen: not reachable.
    expect(isTitleRowReachable({ x: 100, y: -500, width: 800, height: 700 }, screens.slice(0, 1))).toBe(false)
    // Only a sliver (less than 120 px) of the title row on screen.
    expect(isTitleRowReachable({ x: 1850, y: 300, width: 600, height: 400 }, screens.slice(0, 1))).toBe(false)
  })

  it('opens new tab windows offset from the main window and inside its screen', () => {
    const work = screens[0]
    expect(defaultTabWindowBounds({ x: 100, y: 50, width: 1400, height: 900 }, work, 0)).toEqual({ x: 140, y: 90, width: 980, height: 720 })
    expect(defaultTabWindowBounds({ x: 100, y: 50, width: 1400, height: 900 }, work, 2)).toEqual({
      x: 220,
      y: 170,
      width: 980,
      height: 720,
    })
    // Maximized main window: still inside the work area, never smaller than 480 × 360.
    const placed = defaultTabWindowBounds(work, work, 10)
    expect(placed.x + placed.width).toBeLessThanOrEqual(work.x + work.width)
    expect(placed.y + placed.height).toBeLessThanOrEqual(work.y + work.height)
    expect(defaultTabWindowBounds({ x: 0, y: 0, width: 500, height: 400 }, work, 0)).toMatchObject({ width: 480, height: 360 })
  })

  it('reads remembered tab windows tolerantly and round-trips them', () => {
    const windows = [{ tabId: 'tab-1', accountId: 'acc-1', placement: { x: -1920, y: 10.4, width: 800, height: 600, maximized: true } }]
    expect(parseSavedTabWindows(serializeTabWindows(windows))).toEqual([
      { tabId: 'tab-1', accountId: 'acc-1', placement: { x: -1920, y: 10, width: 800, height: 600, maximized: true } },
    ])
    expect(parseSavedTabWindows(null)).toEqual([])
    expect(parseSavedTabWindows({ windows: 'x' })).toEqual([])
    const mixed = parseSavedTabWindows({
      windows: [
        { tabId: '../evil', accountId: 'acc-1', x: 0, y: 0, width: 800, height: 600, maximized: false },
        { tabId: 'tab-2', accountId: 'acc-1', x: 0, y: 0, width: 0, height: 600, maximized: false },
        { tabId: 'tab-3', accountId: 'acc-1', x: 0, y: 0, width: 800, height: 600, maximized: false },
        { tabId: 'tab-3', accountId: 'acc-1', x: 5, y: 5, width: 800, height: 600, maximized: false },
      ],
    })
    expect(mixed.map((item) => [item.tabId, item.placement.x])).toEqual([['tab-3', 0]])
    const many = Array.from({ length: MAX_TAB_WINDOWS + 5 }, (_, index) => ({
      tabId: `tab-${index}`,
      accountId: 'acc-1',
      x: 0,
      y: 0,
      width: 800,
      height: 600,
      maximized: false,
    }))
    expect(parseSavedTabWindows({ windows: many })).toHaveLength(MAX_TAB_WINDOWS)
  })
})

describe('known websites', () => {
  it('keeps accounts working when their website leaves the list of known sites', () => {
    expect(detectSiteId('https://www.instagram.com/p/test/')).toBe('instagram')
    expect(currentSiteId('linkedin', 'https://linkedin.com/')).toBe('linkedin')
    expect(currentSiteId('custom:forum.example', 'https://forum.example/')).toBe('custom:forum.example')
    // An id saved by an older version whose website is no longer known: shown by its address.
    expect(currentSiteId('oldsite', 'https://forum.example/t/1')).toBe('custom:forum.example')
    expect(getSite(currentSiteId('oldsite', 'https://forum.example/t/1'))).toMatchObject({ name: 'forum.example', icon: 'globe' })
    expect(currentSiteId('constructor', 'https://forum.example/')).toBe('custom:forum.example')
    expect(getSite('constructor')).toMatchObject({ name: 'constructor', icon: 'globe' })
  })
})

describe('duplicating an account', () => {
  it('names a copy after the original with the first free number, ignoring case', () => {
    expect(copyName('Shop', ['Shop'])).toBe('Shop (copy)')
    expect(copyName('  Shop ', ['Shop', 'shop (COPY)'])).toBe('Shop (copy 2)')
    // A copy of a copy continues the numbering instead of becoming "Shop (copy) (copy)".
    expect(copyName('Shop (copy)', ['Shop', 'Shop (copy)'])).toBe('Shop (copy 2)')
    expect(copyName('Shop (Copy 2)', ['Shop', 'Shop (copy)', 'Shop (copy 2)'])).toBe('Shop (copy 3)')
    expect(copyName('(copy)', ['(copy)'])).toBe('(copy) (copy)')
  })

  it('keeps the name of a copy within the account form’s limit without cutting a character in half', () => {
    const longest = 'n'.repeat(ACCOUNT_NAME_MAX)
    expect(copyName(longest, [longest])).toBe(`${'n'.repeat(ACCOUNT_NAME_MAX - 7)} (copy)`)
    expect(copyName(longest, [longest, `${'n'.repeat(ACCOUNT_NAME_MAX - 7)} (copy)`])).toBe(`${'n'.repeat(ACCOUNT_NAME_MAX - 9)} (copy 2)`)
    // An emoji takes two units: it is kept whole or left out, never split.
    expect(copyName(`${'a'.repeat(51)}😀😀`, [])).toBe(`${'a'.repeat(51)}😀 (copy)`)
    expect(copyName(`${'a'.repeat(52)}😀`, [])).toBe(`${'a'.repeat(52)} (copy)`)
    for (const name of [longest, `${'a'.repeat(51)}😀😀`, `${'a'.repeat(52)}😀`]) {
      expect(copyName(name, []).length).toBeLessThanOrEqual(ACCOUNT_NAME_MAX)
    }
  })

  it('gives a copy the next colour its group does not use, never the original’s', () => {
    expect(nextFreeColor('blue', ['blue', 'indigo'])).toBe('violet')
    expect(nextFreeColor('slate', ['slate'])).toBe('red')
    expect(nextFreeColor('blue', [...ACCOUNT_COLORS])).toBe('indigo')
  })

  it('copies everything but id, name and colour, and goes directly below the original', () => {
    const original: Account = {
      id: 'a1',
      groupId: 'g1',
      siteId: 'linkedin',
      name: 'Personal',
      homeUrl: 'https://linkedin.com/',
      color: 'blue',
      avatar: { kind: 'image', src: 'data:image/png;base64,iVBORw0KGgo=' },
      icon: 'mail',
      neverSleep: true,
      notifications: 'badge-only',
    }
    const accounts: Account[] = [
      original,
      { ...original, id: 'a2', groupId: 'g2', name: 'Other', color: 'indigo' },
      { ...original, id: 'a3', name: 'Third', color: 'violet' },
    ]
    const copy = accountCopy(original, accounts, 'a4')
    // Indigo is used only in another group, so it is free in this one.
    expect(copy).toEqual({ ...original, id: 'a4', name: 'Personal (copy)', color: 'indigo' })
    expect(copy.avatar).not.toBe(original.avatar)
    expect(insertAccountAfter(accounts, 'a1', copy).map((account) => account.id)).toEqual(['a1', 'a4', 'a2', 'a3'])
    expect(insertAccountAfter(accounts, 'gone', copy).map((account) => account.id)).toEqual(['a1', 'a2', 'a3', 'a4'])
  })

  it('keeps "(copy)" visible when the sidebar shortens a long name', () => {
    expect(splitNameForTruncation('Business Page Marketing (copy)')).toEqual({ head: 'Business Page Marketing', tail: ' (copy)' })
    expect(splitNameForTruncation('Business Page Marketing (copy 12)')).toEqual({ head: 'Business Page Marketing', tail: ' (copy 12)' })
    expect(splitNameForTruncation('Shop Crème Brûlée 2')).toEqual({ head: 'Shop Crème Brûlée', tail: ' 2' })
    expect(splitNameForTruncation('Marketing (copies)')).toEqual({ head: 'Marketing (copies)', tail: '' })
  })
})
