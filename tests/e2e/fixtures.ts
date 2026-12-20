import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  _electron as electron,
  expect,
  test as base,
  type ElectronApplication,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test'
import { startTestSite, type TestSite } from '../test-site/server'

export const ROOT = resolve(import.meta.dirname, '../..')

/**
 * The real desktop app (built `out/` folder) with a disposable data folder. The local test site
 * plays the role of the websites; no real website or account is ever used.
 */
export class ZeApp {
  app!: ElectronApplication
  ui!: Page

  constructor(
    readonly dataDir: string,
    readonly site: TestSite,
  ) {}

  async launch(extraEnv: Record<string, string> = {}, extraArgs: string[] = [], executablePath?: string): Promise<void> {
    this.app = await electron.launch({
      args: executablePath ? extraArgs : [...extraArgs, ROOT],
      ...(executablePath ? { executablePath } : {}),
      cwd: ROOT,
      env: {
        ...process.env,
        ZE_DATA_DIR: this.dataDir,
        ZE_TEST: '1',
        ZE_ADBLOCK_LISTS: this.site.url('/filters.txt'),
        ZE_DOWNLOADS_DIR: join(this.dataDir, 'test-downloads'),
        ...extraEnv,
      },
    })
    this.ui = await this.app.firstWindow()
    await this.ui.waitForSelector('[data-testid="welcome"], [data-testid="account-list"]', { timeout: 30_000 })
  }

  async close(): Promise<void> {
    await this.app.close()
  }

  async restart(): Promise<void> {
    await this.close()
    await this.launch()
  }

  accountRow(name: string): Locator {
    return this.ui.locator('[data-account-id]', { hasText: name })
  }

  tabs(): Locator {
    return this.ui.getByTestId('tab-strip').getByRole('tab')
  }

  /** Adds an account through the UI and waits until it is listed. */
  async addAccount(name: string, homePath: string): Promise<void> {
    await addAccountViaUi(this.ui, this.site, name, homePath)
  }

  async selectAccount(name: string): Promise<void> {
    await this.accountRow(name).click()
    await expect(this.accountRow(name)).toHaveAttribute('aria-current', 'page')
  }

  /** Which website views of the main window are currently shown (URL → visible). */
  async viewVisibility(): Promise<{ url: string; visible: boolean }[]> {
    return this.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .filter((window) => window.contentView.children.length > 0)
        .flatMap((window) =>
          window.contentView.children.map((view) => ({
            url: 'webContents' in view ? (view as Electron.WebContentsView).webContents.getURL() : '',
            visible: view.getVisible(),
          })),
        ),
    )
  }

  /** URLs of the website views that are visible (exactly one while a page is shown). */
  async visibleUrls(): Promise<string[]> {
    return (await this.viewVisibility()).filter((view) => view.visible).map((view) => view.url)
  }

  /**
   * Presses keys inside a web page through the native input path (like a real keyboard).
   * Playwright's own keyboard bypasses Electron's input hooks, so app shortcuts would not see it.
   */
  async pressInPage(marker: string, keyCode: string, modifiers: ('control' | 'alt' | 'shift')[] = []): Promise<void> {
    await this.app.evaluate(
      async ({ webContents }, { marker, keyCode, modifiers }) => {
        const contents = webContents.getAllWebContents().find((item) => item.getURL().includes(marker))
        if (!contents) throw new Error(`no page with ${marker}`)
        // Focus moves asynchronously; a key sent before the page has focus can be dropped.
        contents.focus()
        for (let waited = 0; !contents.isFocused() && waited < 2000; waited += 20) await new Promise((resolve) => setTimeout(resolve, 20))
        if (!contents.isFocused()) throw new Error(`the page with ${marker} did not get keyboard focus`)
        contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
        contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
      },
      { marker, keyCode, modifiers },
    )
  }

  /** Runs JavaScript in a web page through the main process (works after a renderer crash, unlike Playwright's page handle). */
  async evaluateInView<T>(marker: string, script: string): Promise<T> {
    return this.app.evaluate(
      async ({ webContents }, { marker, script }) => {
        const contents = webContents.getAllWebContents().find((item) => item.getURL().includes(marker) && !item.isCrashed())
        if (!contents) throw new Error(`no live page with ${marker}`)
        return (await contents.executeJavaScript(script)) as T
      },
      { marker, script },
    )
  }

  /** The interface of an open tab window (a tab shown in its own window); waits until it is ready. */
  async tabWindow(timeout = 20_000): Promise<Page> {
    const deadline = Date.now() + timeout
    for (;;) {
      const found = this.app
        .context()
        .pages()
        .find((page) => !page.isClosed() && page.url().includes('window=tab'))
      if (found) {
        await found.waitForSelector('[data-testid="tab-window"]', { timeout: Math.max(1000, deadline - Date.now()) })
        return found
      }
      if (Date.now() > deadline) throw new Error('No tab window opened')
      await new Promise((done) => setTimeout(done, 100))
    }
  }

  /** Moves a tab of the main window into its own window through the tab's right-click menu. */
  async moveTabToWindow(index = 0): Promise<Page> {
    await this.tabs().nth(index).click({ button: 'right' })
    await this.ui.getByRole('menuitem', { name: 'Move to new window' }).click()
    return this.tabWindow()
  }

  /** Open tab windows (windows of the app's interface that show one tab). */
  async tabWindowCount(): Promise<number> {
    return this.app.evaluate(
      ({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().filter(
          (window) => !window.isDestroyed() && !window.webContents.isDestroyed() && window.webContents.getURL().includes('window=tab'),
        ).length,
    )
  }

  /** Which window shows each website view, and whether it is visible. */
  async viewWindows(): Promise<{ window: 'main' | 'tab'; url: string; visible: boolean }[]> {
    return this.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .filter((window) => !window.isDestroyed() && !window.webContents.isDestroyed())
        .flatMap((window) =>
          window.contentView.children.map((view) => ({
            window: window.webContents.getURL().includes('window=tab') ? ('tab' as const) : ('main' as const),
            url: 'webContents' in view ? (view as Electron.WebContentsView).webContents.getURL() : '',
            visible: view.getVisible(),
          })),
        ),
    )
  }

  closeTabButton(index: number): Locator {
    return this.ui
      .getByTestId('tab-strip')
      .getByRole('button', { name: /^Close / })
      .nth(index)
  }

  /** Website pages currently alive (WebContentsViews and popups), excluding the app UI. */
  webPages(): Page[] {
    return this.app
      .context()
      .pages()
      .filter((page) => page !== this.ui && !page.isClosed() && page.url().startsWith(this.site.origin))
  }

  /** The live website page whose URL contains `marker` (waits until it exists). */
  async page(marker: string, timeout = 20_000): Promise<Page> {
    const deadline = Date.now() + timeout
    for (;;) {
      const found = this.webPages().find((page) => page.url().includes(marker))
      if (found) {
        await found.waitForLoadState('domcontentloaded')
        return found
      }
      if (Date.now() > deadline)
        throw new Error(
          `No website page with "${marker}" (pages: ${this.webPages()
            .map((p) => p.url())
            .join(', ')})`,
        )
      await new Promise((done) => setTimeout(done, 100))
    }
  }

  async signIn(page: Page, user: string): Promise<void> {
    await signInToTestSite(page, user)
  }

  /** Identity shown by an account page through cookie, localStorage and IndexedDB. */
  async identity(page: Page): Promise<string[]> {
    return readTestIdentity(page)
  }
}

export async function addAccountViaUi(ui: Page, site: TestSite, name: string, homePath: string): Promise<void> {
  const welcome = ui.getByRole('button', { name: 'Add your first account' })
  if (await welcome.isVisible()) await welcome.click()
  else await ui.getByTestId('account-list').locator('xpath=..').getByRole('button', { name: 'Add account' }).click()
  const dialog = ui.getByRole('dialog')
  await dialog.locator('#account-name').fill(name)
  await dialog.locator('#account-url').fill(site.url(homePath))
  await dialog.getByRole('button', { name: 'Add account' }).click()
  await expect(ui.locator('[data-account-id]', { hasText: name })).toBeVisible()
}

export async function signInToTestSite(page: Page, user: string): Promise<void> {
  // The app may move keyboard focus to a page that has just been shown while the test types into
  // it (seen once: "Bob" arrived as "Bo"); type again until the field holds the whole name.
  await expect(async () => {
    await page.locator('#user').fill(user)
    await expect(page.locator('#user')).toHaveValue(user, { timeout: 500 })
  }).toPass({ timeout: 10_000 })
  await page.locator('#login').click()
  await expect(page.locator('#status')).toHaveText(`Signed in as ${user}`)
  await expect(page.locator('#idb-user')).toHaveText(user)
}

export async function readTestIdentity(page: Page): Promise<string[]> {
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1')
  return [
    await page.locator('#cookie-user').innerText(),
    await page.locator('#storage-user').innerText(),
    await page.locator('#idb-user').innerText(),
  ]
}

interface Fixtures {
  ze: ZeApp
}

interface WorkerFixtures {
  site: TestSite
}

export const test = base.extend<Fixtures, WorkerFixtures>({
  site: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const site = await startTestSite()
      await use(site)
      await site.close()
    },
    { scope: 'worker' },
  ],
  ze: async ({ site }, use, testInfo) => {
    const dataDir = mkdtempSync(join(tmpdir(), 'ze-e2e-'))
    const ze = new ZeApp(dataDir, site)
    await ze.launch()
    await use(ze)
    if (testInfo.status !== testInfo.expectedStatus) await attachDiagnostics(ze, testInfo).catch(() => {})
    await ze.app.close().catch(() => {})
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  },
})

/** After a failure: windows, website views (visibility and bounds) and the end of the app log. */
async function attachDiagnostics(ze: ZeApp, testInfo: TestInfo): Promise<void> {
  const windows = await ze.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) => ({
      visible: window.isVisible(),
      focused: window.isFocused(),
      content: window.getContentBounds(),
      views: window.contentView.children.map((view) => ({
        url: 'webContents' in view ? (view as Electron.WebContentsView).webContents.getURL() : '',
        visible: view.getVisible(),
        bounds: view.getBounds(),
      })),
    })),
  )
  const ui = await ze.ui.evaluate(() => ({ visibility: document.visibilityState, size: [innerWidth, innerHeight] }))
  // Files in the test's output folder (kept for failed tests and uploaded by CI).
  const write = async (name: string, body: string) => {
    writeFileSync(testInfo.outputPath(name), body)
    await testInfo.attach(name, { path: testInfo.outputPath(name), contentType: 'text/plain' })
  }
  await write('windows.json', JSON.stringify({ ui, windows }, null, 2))
  const log = join(ze.dataDir, 'logs', 'main.log')
  if (existsSync(log)) await write('main.log', readFileSync(log, 'utf8').split('\n').slice(-200).join('\n'))
}

export { expect }
