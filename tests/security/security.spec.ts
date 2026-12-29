import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ZeBridge } from '@core/ipc/contract'
import { expect, test } from '../e2e/fixtures'

/**
 * Security boundaries of the desktop app, verified in the running application: websites are
 * untrusted and must not reach Node.js, the app's bridge, local files or other accounts.
 */
test('every web page runs sandboxed, isolated and without Node.js', async ({ ze }) => {
  await ze.addAccount('Account A', '/links?acct=A')
  await ze.page('/links')
  await ze.ui.getByRole('button', { name: 'New tab' }).click()
  await expect(ze.tabs()).toHaveCount(2)

  const preferences = await ze.app.evaluate(({ webContents }) =>
    webContents
      .getAllWebContents()
      .filter((contents) => contents.getType() !== 'remote')
      // getLastWebPreferences() is an internal Electron API (no public equivalent); if a future
      // Electron removes it this test fails loudly instead of silently passing.
      .map((contents) => ({
        url: contents.getURL(),
        preferences: (contents as unknown as { getLastWebPreferences(): Electron.WebPreferences | null }).getLastWebPreferences(),
      })),
  )
  expect(preferences.length).toBeGreaterThanOrEqual(3)
  for (const { url, preferences: prefs } of preferences) {
    expect.soft(prefs?.sandbox, `sandbox for ${url}`).toBe(true)
    expect.soft(prefs?.contextIsolation, `context isolation for ${url}`).toBe(true)
    expect.soft(prefs?.nodeIntegration, `node integration for ${url}`).toBe(false)
    expect.soft(prefs?.webviewTag, `webview tag for ${url}`).toBe(false)
  }

  const page = await ze.page('/links')
  expect(
    await page.evaluate(() => [
      typeof (window as { require?: unknown }).require,
      typeof (window as { process?: unknown }).process,
      typeof (window as { ze?: unknown }).ze,
    ]),
  ).toEqual(['undefined', 'undefined', 'undefined'])
})

test('web pages cannot open local files; the address bar only accepts web addresses', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  const page = await ze.page('acct=A')
  await page.evaluate(() => {
    location.href = 'file:///C:/Windows/win.ini'
  })
  await page.waitForTimeout(500)
  expect(page.url()).toContain('/account?acct=A')

  const address = ze.ui.getByTestId('address-field')
  await address.getByRole('button', { name: /^Address:/u }).click()
  await address.getByRole('textbox', { name: 'Address' }).fill('file:///C:/Windows/win.ini')
  await address.getByRole('textbox', { name: 'Address' }).press('Enter')
  await expect(ze.ui.getByTestId('state-invalid-url')).toBeVisible()
})

test('the app UI cannot be navigated away, opens no windows and runs under a strict content policy', async ({ ze }) => {
  const windowsBefore = ze.app.windows().length
  const opened = await ze.ui.evaluate(() => window.open('https://example.invalid/') === null)
  expect(opened).toBe(true)
  await ze.ui.evaluate(() => {
    location.href = 'https://example.invalid/'
  })
  await ze.ui.waitForTimeout(500)
  expect(ze.ui.url()).toBe('app://ui/index.html')
  expect(ze.app.windows()).toHaveLength(windowsBefore)
  // Injected inline scripts must not run (code evaluated by the test tool itself is exempt from CSP).
  const injected = await ze.ui.evaluate(
    () =>
      new Promise<{ inline: boolean; remote: boolean }>((resolve) => {
        const flags = window as unknown as { __inline?: boolean; __remote?: boolean }
        const inline = document.createElement('script')
        inline.textContent = 'window.__inline = true'
        document.head.append(inline)
        const remote = document.createElement('script')
        remote.src = 'https://example.invalid/evil.js'
        remote.onerror = () => resolve({ inline: flags.__inline === true, remote: false })
        remote.onload = () => resolve({ inline: flags.__inline === true, remote: true })
        document.head.append(remote)
        setTimeout(() => resolve({ inline: flags.__inline === true, remote: false }), 1000)
      }),
  )
  expect(injected).toEqual({ inline: false, remote: false })
  expect(await ze.ui.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toContain("script-src 'self'")
})

test('the main process rejects malformed and unknown commands', async ({ ze }) => {
  const result = await ze.ui.evaluate(async () => {
    const bridge = (window as unknown as { ze: { invoke: (command: string, payload: unknown) => Promise<unknown> } }).ze
    const errors: string[] = []
    for (const [command, payload] of [
      ['account:select', { accountId: '../../Windows' }],
      ['account:delete', { accountId: 42 }],
      ['shell:openExternal', { url: 'file:///C:/' }],
      ['settings:update', { patch: { sidebarWidth: 1_000_000 } }],
      ['bookmarks:add', { parentId: null, title: 'x', url: 42 }],
      ['bookmarks:open', { bookmarkId: '../../Windows' }],
      ['bookmarks:move', { bookmarkId: 'bm-1', parentId: null, index: -1 }],
      ['image:download', { url: 5 }],
      ['bookmarks:moveMany', { bookmarkIds: [], parentId: null, index: 0 }],
      ['tab:closeSide', { accountId: 'a', tabId: 't', side: 'middle' }],
      ['bookmarks:update', { bookmarkId: 'bm-1', icon: 'x'.repeat(5000) }],
      ['signin:check', { accountId: '../../Windows' }],
    ] as const) {
      try {
        await bridge.invoke(command, payload)
        errors.push('accepted')
      } catch (error) {
        errors.push((error as Error).message)
      }
    }
    return errors
  })
  expect(result).toEqual([
    'Invalid request.',
    'Invalid request.',
    'Unknown command.',
    'Invalid request.',
    'Invalid request.',
    'Invalid request.',
    'Invalid request.',
    'Invalid request.',
    'Invalid request.',
    'Invalid request.',
    'Invalid request.',
    'Invalid request.',
  ])
})

test('website permissions are denied unless the user allows them', async ({ ze }) => {
  await ze.addAccount('Account A', '/notify?acct=A')
  const page = await ze.page('/notify')
  await page.locator('#ask').click()
  const prompt = ze.ui.getByTestId('prompt-bar')
  await expect(prompt).toContainText('wants to show notifications')
  await prompt.getByTestId('prompt-block').click()
  await expect(page.locator('#result')).toHaveText('denied')
  await expect(prompt).toBeHidden()
})

test('links to other applications need confirmation; dangerous ones are refused', async ({ ze }) => {
  await ze.addAccount('Account A', '/links?acct=A')
  const page = await ze.page('/links')
  // A plain click: Playwright would otherwise wait for the navigation the prompt is holding.
  await page.evaluate(() => document.getElementById('mailto')?.click())
  const prompt = ze.ui.getByTestId('prompt-bar')
  await expect(prompt).toContainText('mailto')
  await prompt.getByTestId('prompt-block').click()
  await expect(prompt).toBeHidden()

  await page.evaluate(() => {
    const link = document.createElement('a')
    link.href = 'ms-msdt:/id PCWDiagnostic'
    document.body.append(link)
    link.click()
  })
  await page.waitForTimeout(800)
  await expect(prompt).toBeHidden()
})

test('the app itself contacts no servers: only the websites that are opened (privacy)', async ({ ze }) => {
  // Chromium's network log records every connection of every process from start to exit.
  const netLog = join(ze.dataDir, 'net-log.json')
  await ze.close()
  await ze.launch({}, [`--log-net-log=${netLog}`])
  await ze.addAccount('Account A', '/unsaved?acct=A')
  const page = await ze.page('/unsaved')
  // Misspelled words start the spell checker (it must not download dictionaries).
  await page.locator('#text').click()
  await page.keyboard.type('Thiss sentense has mispelled wurds ')
  await ze.ui.keyboard.press('Control+,')
  await expect(ze.ui.getByTestId('settings-page')).toBeVisible()
  await ze.ui.keyboard.press('Escape')
  await page.waitForTimeout(3000)
  await ze.close()

  const hosts = new Set([...readFileSync(netLog, 'utf8').matchAll(/\b(?:https?|wss?):\/\/([a-z0-9.-]+)/giu)].map((match) => match[1]))
  // Test mode loads ad-block lists from the local test site; in normal use the only other
  // traffic of the app's own is the ad-block filter download (REQUIREMENTS 14).
  expect([...hosts]).toEqual(['127.0.0.1'])
})

test('notification permission in an allowed account does not enable an unregistered iframe', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/notify?acct=A')
  const page = await ze.page('/notify')
  await page.locator('#ask').click()
  await ze.ui.getByTestId('prompt-allow').click()
  await expect(page.locator('#result')).toHaveText('granted')
  await page.evaluate((url) => {
    const frame = document.createElement('iframe')
    frame.src = url
    document.body.append(frame)
  }, site.url('/notify?frame=1'))
  await expect.poll(() => page.frames().find((frame) => frame.url().includes('frame=1')) !== undefined).toBe(true)
  const frame = page.frames().find((item) => item.url().includes('frame=1'))
  if (!frame) throw new Error('The notification test iframe was not created.')
  expect(await frame.evaluate(() => Notification.permission)).toBe('denied')
  expect(await frame.evaluate(() => ('ze' in window ? typeof window.ze : 'undefined'))).toBe('undefined')
})

test('websites cannot shape popup windows: always framed, closable, on screen and titled with their site first', async ({ ze }) => {
  await ze.addAccount('Account A', '/links?acct=A')
  const page = await ze.page('/links')
  await page.locator('#hostile-popup').click()
  await expect.poll(() => ze.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(2)
  const popup = await ze.app.evaluate(({ BrowserWindow, screen }) => {
    const [main] = BrowserWindow.getAllWindows().filter((window) => window.getParentWindow() === null)
    const window = BrowserWindow.getAllWindows().find((item) => item.getParentWindow() !== null)!
    const bounds = window.getBounds()
    const content = window.getContentBounds()
    const work = screen.getDisplayMatching(main.getBounds()).workArea
    return {
      framed: bounds.height - content.height > 0,
      kiosk: window.isKiosk(),
      fullScreen: window.isFullScreen(),
      alwaysOnTop: window.isAlwaysOnTop(),
      closable: window.isClosable(),
      modal: window.isModal(),
      opacity: window.getOpacity(),
      // A few pixels of rounding at fractional Windows display scaling.
      onScreen:
        bounds.x >= work.x - 8 &&
        bounds.y >= work.y - 8 &&
        bounds.x + bounds.width <= work.x + work.width + 8 &&
        bounds.y + bounds.height <= work.y + work.height + 8,
    }
  })
  expect(popup).toEqual({
    framed: true,
    kiosk: false,
    fullScreen: false,
    alwaysOnTop: false,
    closable: true,
    modal: false,
    opacity: 1,
    onScreen: true,
  })
  await expect
    .poll(() =>
      ze.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((item) => item.getParentWindow() !== null)
          ?.getTitle(),
      ),
    )
    .toMatch(/^127\.0\.0\.1 — /u)
})

test('allowing the microphone never allows the camera; each device is remembered separately', async ({ ze }) => {
  await ze.addAccount('Account A', '/media?acct=A')
  const page = await ze.page('/media')
  const prompt = ze.ui.getByTestId('prompt-bar')

  await page.locator('#mic').click()
  await expect(prompt).toContainText('wants to use your microphone')
  await prompt.getByTestId('prompt-allow').click()
  await expect(page.locator('#result')).toHaveText('granted:audio')

  await page.locator('#cam').click()
  await expect(prompt).toContainText('wants to use your camera')
  await prompt.getByTestId('prompt-block').click()
  await expect(page.locator('#result')).toHaveText('NotAllowedError')

  // Remembered per device: the microphone is allowed again without asking, the camera stays blocked.
  await page.locator('#mic').click()
  await expect(page.locator('#result')).toHaveText('granted:audio')
  await page.locator('#cam').click()
  await expect(page.locator('#result')).toHaveText('NotAllowedError')
  await expect(prompt).toBeHidden()
})

test('electron-log cannot be reached over IPC and client certificates are never sent', async ({ ze }) => {
  const result = await ze.app.evaluate(({ app, ipcMain }) => ({
    logListeners: ipcMain.listenerCount('__ELECTRON_LOG__'),
    certificateHandlers: app.listenerCount('select-client-certificate'),
  }))
  expect(result).toEqual({ logListeners: 0, certificateHandlers: 1 })
})

test('websites cannot capture the screen, neither with getDisplayMedia nor with legacy desktop capture', async ({ ze }) => {
  await ze.addAccount('Account A', '/screen?acct=A')
  const page = await ze.page('/screen')
  for (const button of ['#share', '#legacy']) {
    await page.locator('#result').evaluate((element) => (element.textContent = '-'))
    await page.locator(button).click()
    await expect(page.locator('#result')).not.toHaveText('-')
    expect(await page.locator('#result').innerText()).not.toMatch(/^shared/u)
  }
  // Refused without asking: no prompt or picker that could be mistaken for consent.
  await expect(ze.ui.getByTestId('prompt-bar')).toBeHidden()
  await expect(ze.ui.getByRole('dialog')).toHaveCount(0)
})

test('a tab window’s interface may only act on its own tab and receives only that tab’s state', async ({ ze }) => {
  await ze.addAccount('Account A', '/links?acct=A')
  await ze.page('/links')
  await ze.ui.getByRole('button', { name: 'New tab' }).click()
  await expect(ze.tabs()).toHaveCount(2)
  await ze.addAccount('Account B', '/account?acct=B')
  await ze.page('acct=B')
  await ze.selectAccount('Account A')
  const tabWindow = await ze.moveTabToWindow(0)

  const state = await ze.ui.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
  const accountA = state.config!.accounts.find((account) => account.name === 'Account A')!
  const accountB = state.config!.accounts.find((account) => account.name === 'Account B')!
  const [own, other] = state.runtime.sessions[accountA.id].tabs
  const tabB = state.runtime.sessions[accountB.id].tabs[0]
  const attempt = (command: string, payload: unknown) =>
    tabWindow.evaluate(
      ([name, input]) =>
        (window as unknown as { ze: { invoke: (command: string, payload: unknown) => Promise<unknown> } }).ze.invoke(name, input).then(
          () => 'ok',
          (error: Error) => error.message,
        ),
      [command, payload] as const,
    )

  // Commands outside the tab window's fixed set, or naming another tab, are refused.
  expect(await attempt('account:delete', { accountId: accountB.id })).toBe('Not allowed.')
  expect(await attempt('account:duplicate', { accountId: accountA.id })).toBe('Not allowed.')
  // Bookmarks are shared by all accounts: a tab window may open one in its own tab, not change them.
  expect(await attempt('bookmarks:add', { parentId: null, title: 'x', url: 'https://example.com/' })).toBe('Not allowed.')
  expect(await attempt('bookmarks:delete', { bookmarkId: 'bm-1' })).toBe('Not allowed.')
  expect(await attempt('bookmarks:import', {})).toBe('Not allowed.')
  expect(await attempt('bookmarks:export', {})).toBe('Not allowed.')
  expect(await attempt('bookmarks:open', { bookmarkId: 'bm-missing' })).toBe('This bookmark no longer exists.')
  // Image downloads and website icons for bookmarks belong to the main window.
  expect(await attempt('image:download', { url: 'https://images.example/a.png' })).toBe('Not allowed.')
  expect(await attempt('bookmarks:pageIcon', { url: 'https://example.com/', icon: 'data:image/png;base64,AAAA' })).toBe('Not allowed.')
  // Organising bookmarks, opening a folder and closing other tabs belong to the main window too.
  expect(await attempt('bookmarks:deleteMany', { bookmarkIds: ['bm-1'] })).toBe('Not allowed.')
  expect(await attempt('bookmarks:setGroup', { bookmarkIds: ['bm-1'], groupId: null })).toBe('Not allowed.')
  expect(await attempt('bookmarks:openAll', { bookmarkId: 'bm-1' })).toBe('Not allowed.')
  expect(await attempt('tab:closeSide', { accountId: accountA.id, tabId: 'tab-1', side: 'left' })).toBe('Not allowed.')
  expect(await attempt('backup:export', { includePasswords: false })).toBe('Not allowed.')
  expect(await attempt('signin:check', {})).toBe('Not allowed.')
  expect(await attempt('signin:open', { accountId: accountA.id })).toBe('Not allowed.')
  expect(await attempt('settings:update', { patch: { adblock: false } })).toBe('Not allowed.')
  expect(await attempt('logins:reveal', { loginId: 'login-1' })).toBe('Not allowed.')
  expect(await attempt('tab:openWindow', { accountId: accountA.id, tabId: other.id })).toBe('Not allowed.')
  expect(await attempt('tab:navigate', { accountId: accountA.id, tabId: other.id, input: 'example.com' })).toBe('Not allowed.')
  expect(await attempt('tab:reload', { accountId: accountB.id, tabId: tabB.id })).toBe('Not allowed.')
  expect(await attempt('prompt:respond', { promptId: 'prompt-1', allow: true, remember: true })).toBe('Not allowed.')
  // Its own tab works.
  expect(await attempt('tab:reload', { accountId: accountA.id, tabId: own.id })).toBe('ok')
  const after = await ze.ui.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
  expect(after.config!.accounts).toHaveLength(2)
  expect(after.config!.settings.adblock).toBe(true)

  // The tab window's state holds only its own tab: no other tabs, downloads or permissions.
  const scoped = await tabWindow.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
  expect(Object.keys(scoped.runtime.sessions)).toEqual([accountA.id])
  expect(scoped.runtime.sessions[accountA.id].tabs.map((tab) => tab.id)).toEqual([own.id])
  expect(scoped.downloads).toEqual([])
  expect(scoped.permissions).toEqual([])

  // Hardened like the main window's interface: it cannot open windows or navigate away.
  expect(await tabWindow.evaluate(() => window.open('https://example.invalid/') === null)).toBe(true)
  await tabWindow.evaluate(() => {
    location.href = 'https://example.invalid/'
  })
  await tabWindow.waitForTimeout(500)
  expect(tabWindow.url()).toContain('window=tab')
  // The page in the tab window still has no access to the app's bridge.
  expect(await ze.evaluateInView('/links', 'typeof window.ze')).toBe('undefined')
})
