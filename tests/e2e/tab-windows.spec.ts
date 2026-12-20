import type { Page } from '@playwright/test'
import { expect, test, type ZeApp } from './fixtures'

/**
 * Tabs in their own windows (owner request #86): a page on a second monitor while the main window
 * keeps working — same account session, no reload, own navigation and questions, back on close,
 * reopened after a restart.
 */

/** The page's identity and a value set in it before it moved (gone if the page had reloaded). */
async function marker(ze: ZeApp, url: string): Promise<string> {
  return ze.evaluateInView<string>(url, 'String(window.__zeMarker)')
}

async function setMarker(ze: ZeApp, url: string): Promise<void> {
  await ze.evaluateInView(url, 'window.__zeMarker = "kept"')
}

async function tabWindowBounds(ze: ZeApp) {
  return ze.app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('window=tab'))
    return window ? { ...window.getNormalBounds(), maximized: window.isMaximized() } : null
  })
}

async function closeTabWindowLikeTheUser(ze: ZeApp): Promise<void> {
  // The same 'close' path as the window's X button or Alt+F4.
  await ze.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().includes('window=tab'))
      ?.close()
  })
  await expect.poll(() => ze.tabWindowCount()).toBe(0)
}

test('a tab moves into its own window without reloading, and both windows work at the same time', async ({ ze }) => {
  await ze.addAccount('Social A', '/account?acct=A')
  const pageA = await ze.page('acct=A')
  await ze.signIn(pageA, 'alice')
  await setMarker(ze, 'acct=A')

  const tabWindow = await ze.moveTabToWindow()
  // The window names its account (toolbar and window title) and shows the same, signed-in page.
  await expect(tabWindow.getByTestId('tab-window-account')).toContainText('Social A')
  await expect.poll(() => tabWindow.title()).toMatch(/— Social A$/u)
  expect(await marker(ze, 'acct=A')).toBe('kept')
  await expect
    .poll(async () => (await ze.viewWindows()).filter((view) => view.url.includes('acct=A')))
    .toEqual([{ window: 'tab', url: expect.stringContaining('acct=A'), visible: true }])
  expect(await ze.identity(await ze.page('acct=A'))).toEqual(['alice', 'alice', 'alice'])

  // The main window explains where the tab is and marks it in the tab strip.
  await expect(ze.ui.getByTestId('state-in-own-window')).toBeVisible()
  await expect(ze.ui.getByTestId('tab-in-window')).toBeVisible()

  // Another account in the main window: both pages are shown and usable at the same time.
  await ze.addAccount('Forum B', '/account?acct=B')
  const pageB = await ze.page('acct=B')
  await expect
    .poll(async () => (await ze.visibleUrls()).sort())
    .toEqual([expect.stringContaining('acct=A'), expect.stringContaining('acct=B')])
  await ze.signIn(pageB, 'bob')
  await (await ze.page('acct=A')).locator('#user').fill('typed in window')
  await expect((await ze.page('acct=A')).locator('#user')).toHaveValue('typed in window')
  expect(await ze.identity(await ze.page('acct=A'))).toEqual(['alice', 'alice', 'alice'])
  expect(await ze.identity(pageB)).toEqual(['bob', 'bob', 'bob'])

  // "Show window" in the main window brings it back from the taskbar.
  await ze.selectAccount('Social A')
  const tabWindowState = () =>
    ze.app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('window=tab'))!
      return { minimized: window.isMinimized(), visible: window.isVisible() }
    })
  await ze.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((item) => item.webContents.getURL().includes('window=tab'))!
      .minimize()
  })
  await expect.poll(async () => (await tabWindowState()).minimized).toBe(true)
  await ze.ui.getByRole('button', { name: 'Show window' }).click()
  await expect.poll(tabWindowState).toEqual({ minimized: false, visible: true })
})

test('the tab window navigates its own page with its toolbar and keyboard shortcuts', async ({ ze, site }) => {
  await ze.addAccount('Social A', '/links?acct=A')
  await ze.page('/links')
  await ze.addAccount('Forum B', '/account?acct=B')
  await ze.page('acct=B')
  await ze.selectAccount('Social A')
  const tabWindow = await ze.moveTabToWindow()

  // Address field and Back/Forward of the tab window act on its page; the main window is unaffected.
  const address = tabWindow.getByTestId('address-field')
  await address.getByRole('button').click()
  await address.getByRole('textbox', { name: 'Address' }).fill(site.url('/title?count=3&acct=A'))
  await address.getByRole('textbox', { name: 'Address' }).press('Enter')
  await expect.poll(() => tabWindow.title()).toBe('(3) Inbox — Social A')
  await tabWindow.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(address).toContainText('/links')
  await tabWindow.getByRole('button', { name: 'Forward', exact: true }).click()
  await expect(address).toContainText('/title')
  await setMarker(ze, '/title')
  await tabWindow.getByRole('button', { name: 'Reload', exact: true }).click()
  await expect.poll(() => marker(ze, '/title')).toBe('undefined')

  // Shortcuts pressed in the page: Ctrl+L edits this window's address, Ctrl+F finds in this page,
  // Ctrl+Plus zooms this page; the main window shows none of it.
  await ze.pressInPage('/title', 'L', ['control'])
  await expect(address.getByRole('textbox', { name: 'Address' })).toBeFocused()
  await address.getByRole('textbox', { name: 'Address' }).press('Escape')
  await ze.pressInPage('/title', 'F', ['control'])
  const find = tabWindow.getByTestId('find-bar')
  await expect(find).toBeVisible()
  await find.getByRole('textbox', { name: 'Find in page' }).fill('Unread')
  await expect(tabWindow.getByTestId('find-status')).toHaveText('1 of 1')
  await expect(ze.ui.getByTestId('find-bar')).toBeHidden()
  await find.getByRole('textbox', { name: 'Find in page' }).press('Escape')
  await expect(find).toBeHidden()
  await ze.pressInPage('/title', '=', ['control'])
  await expect(tabWindow.getByRole('button', { name: /Reset zoom/u })).toHaveText('110%')
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toBeHidden()
  await tabWindow.getByRole('button', { name: /Reset zoom/u }).click()
  await expect(tabWindow.getByRole('button', { name: /Reset zoom/u })).toBeHidden()

  // Account shortcuts belong to the main window: Alt+2 in the tab window's page switches nothing.
  await ze.pressInPage('/title', '2', ['alt'])
  await expect(ze.accountRow('Social A')).toHaveAttribute('aria-current', 'page')
})

test('website questions of a page in a tab window are asked in that window', async ({ ze }) => {
  await ze.addAccount('Social A', '/notify?acct=A')
  await ze.page('/notify')
  const tabWindow = await ze.moveTabToWindow()
  await (await ze.page('/notify')).locator('#ask').click()
  await expect(tabWindow.getByTestId('prompt-bar')).toContainText('wants to')
  // The main window shows the same account, but the question belongs to the other window.
  await expect(ze.ui.getByTestId('prompt-bar')).toBeHidden()
  await tabWindow.getByTestId('prompt-allow').click()
  await expect((await ze.page('/notify')).locator('#result')).toHaveText('granted')
})

test('closing the tab window brings the page back without switching accounts; Move back shows it', async ({ ze }) => {
  await ze.addAccount('Social A', '/account?acct=A')
  await ze.page('acct=A')
  await setMarker(ze, 'acct=A')
  await ze.moveTabToWindow()
  await ze.addAccount('Forum B', '/account?acct=B')
  await ze.page('acct=B')

  await closeTabWindowLikeTheUser(ze)
  await expect(ze.accountRow('Forum B')).toHaveAttribute('aria-current', 'page')
  await ze.selectAccount('Social A')
  await expect(ze.ui.getByTestId('tab-in-window')).toHaveCount(0)
  await expect.poll(() => ze.visibleUrls()).toEqual([expect.stringContaining('acct=A')])
  expect(await marker(ze, 'acct=A')).toBe('kept')

  // Ctrl+W in the tab window's page closes the window the same way.
  await ze.moveTabToWindow()
  await ze.selectAccount('Forum B')
  await ze.pressInPage('acct=A', 'W', ['control'])
  await expect.poll(() => ze.tabWindowCount()).toBe(0)
  await expect(ze.accountRow('Forum B')).toHaveAttribute('aria-current', 'page')
  expect(await marker(ze, 'acct=A')).toBe('kept')

  // "Move back to main window" shows the account and the tab there.
  await ze.selectAccount('Social A')
  const tabWindow = await ze.moveTabToWindow()
  await ze.selectAccount('Forum B')
  await tabWindow.getByTestId('move-back').click()
  await expect.poll(() => ze.tabWindowCount()).toBe(0)
  await expect(ze.accountRow('Social A')).toHaveAttribute('aria-current', 'page')
  await expect.poll(() => ze.visibleUrls()).toEqual([expect.stringContaining('acct=A')])
  expect(await marker(ze, 'acct=A')).toBe('kept')
})

test('links from a tab window open in the main window; sign-in popups open over the tab window', async ({ ze }) => {
  await ze.addAccount('Social A', '/links?acct=A')
  await ze.page('/links')
  await ze.moveTabToWindow()
  await ze.addAccount('Forum B', '/account?acct=B')
  await ze.page('acct=B')

  const links = await ze.page('/links')
  await links.locator('#blank').click()
  // The new tab belongs to the same account and is shown in the main window, which switches to it.
  await expect(ze.accountRow('Social A')).toHaveAttribute('aria-current', 'page')
  await expect(ze.tabs()).toHaveCount(2)
  await expect
    .poll(async () => (await ze.viewWindows()).find((view) => view.visible && view.window === 'main')?.url)
    .toContain('from=blank')

  await links.locator('#open-popup').click()
  const popupParent = () =>
    ze.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) => !window.isDestroyed() && !window.webContents.isDestroyed() && window.webContents.getURL().includes('/popup'))
        ?.getParentWindow()
        ?.webContents.getURL(),
    )
  await expect.poll(popupParent).toContain('window=tab')

  // Closing the tab window with Ctrl+W (as with its X) keeps the sign-in popup: it moves to the main window.
  await ze.pressInPage('/links', 'W', ['control'])
  await expect.poll(() => ze.tabWindowCount()).toBe(0)
  await expect.poll(popupParent).toMatch(/index\.html$/u)
  await (
    await ze.page('/popup')
  )
    .locator('#finish')
    .click()
    .catch(() => {})
  await expect(links.locator('#popup-result')).toHaveText('popup user: none')
})

test('accounts with a tab window stay awake; putting one to sleep closes its window', async ({ ze }) => {
  await ze.addAccount('Social A', '/account?acct=A')
  await ze.page('acct=A')
  await ze.moveTabToWindow()
  await ze.addAccount('Forum B', '/account?acct=B')
  await ze.page('acct=B')

  await ze.ui.getByTestId('browser-menu').click()
  await ze.ui.getByRole('menuitem', { name: 'Put background accounts to sleep' }).click()
  expect(await ze.tabWindowCount()).toBe(1)
  await expect.poll(() => ze.visibleUrls()).toHaveLength(2)

  await ze.accountRow('Social A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Sleep now' }).click()
  await expect.poll(() => ze.tabWindowCount()).toBe(0)
  await expect.poll(async () => (await ze.viewWindows()).some((view) => view.url.includes('acct=A'))).toBe(false)
  // Woken again, its tab is back in the main window.
  await ze.selectAccount('Social A')
  await expect(ze.ui.getByTestId('tab-in-window')).toHaveCount(0)
  await expect.poll(() => ze.visibleUrls()).toEqual([expect.stringContaining('acct=A')])
})

test('tab windows reopen at their position after a restart; closing the main window quits the app', async ({ ze }) => {
  await ze.addAccount('Social A', '/account?acct=A')
  await ze.signIn(await ze.page('acct=A'), 'alice')
  await ze.moveTabToWindow()
  await ze.addAccount('Forum B', '/account?acct=B')
  await ze.page('acct=B')
  const placed = await ze.app.evaluate(({ BrowserWindow, screen }) => {
    const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('window=tab'))!
    const work = screen.getPrimaryDisplay().workArea
    window.setBounds({ x: work.x + 60, y: work.y + 50, width: 700, height: 520 })
    return window.getNormalBounds()
  })

  // Closing the main window (its X) quits the app — tab windows included — after saving.
  const exited = new Promise<void>((resolve) => ze.app.process().once('exit', () => resolve()))
  await ze.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().endsWith('index.html'))
      ?.close()
  })
  await exited

  await ze.launch()
  const tabWindow: Page = await ze.tabWindow()
  await expect(tabWindow.getByTestId('tab-window-account')).toContainText('Social A')
  const restored = await tabWindowBounds(ze)
  expect(restored?.maximized).toBe(false)
  // Same place and size (a pixel or two of rounding at fractional display scaling).
  for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs((restored?.[key] ?? 0) - placed[key])).toBeLessThanOrEqual(2)
  expect(await ze.identity(await ze.page('acct=A'))).toEqual(['alice', 'alice', 'alice'])
  // The main window shows the last account; the restored tab is marked, not shown there as well.
  await expect(ze.accountRow('Forum B')).toHaveAttribute('aria-current', 'page')
  await expect
    .poll(async () =>
      (await ze.viewWindows())
        .filter((view) => view.visible)
        .map((view) => view.window)
        .sort(),
    )
    .toEqual(['main', 'tab'])

  // A position on a screen that is no longer connected falls back to a visible place.
  await ze.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((item) => item.webContents.getURL().includes('window=tab'))!
      .setBounds({ x: -30_000, y: -30_000, width: 700, height: 520 })
  })
  await ze.restart()
  await ze.tabWindow()
  const fallback = await ze.app.evaluate(({ BrowserWindow, screen }) => {
    const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('window=tab'))!
    const bounds = window.getNormalBounds()
    return screen.getAllDisplays().some((display) => {
      const work = display.workArea
      return bounds.x >= work.x - 8 && bounds.y >= work.y - 8 && bounds.y + 40 <= work.y + work.height
    })
  })
  expect(fallback).toBe(true)
})
