import { describe, expect, it } from 'vitest'
import { createBackup, parseBackup } from '@core/domain/backup'
import { normalizeSettings } from '@core/domain/settings'
import { currentSiteId, detectSiteId, getSite } from '@core/domain/sites'
import { DEFAULT_SETTINGS, type WorkspaceConfig } from '@core/domain/types'
import {
  defaultTabWindowBounds,
  isTitleRowReachable,
  MAX_TAB_WINDOWS,
  parseSavedTabWindows,
  serializeTabWindows,
} from '@core/domain/window-placement'
import { isReservedInPage, matchShortcut } from '@core/shortcuts'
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
