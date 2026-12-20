import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { chromium, type Browser, type Page } from '@playwright/test'
import type { TestSite } from '../test-site/server'
import { addAccountViaUi, expect, readTestIdentity, ROOT, signInToTestSite } from './fixtures'
import { closePortable } from './portable-fixture'

/** Launch the actual hardened executable directly, without a Windows cmd/inspector process tree. */
export class NativePortable {
  ui!: Page
  process!: ChildProcess
  private browser: Browser | null = null

  constructor(
    readonly exe: string,
    readonly dataDir: string,
    readonly site: TestSite,
  ) {}

  async launch(extraEnv: Record<string, string> = {}, executable = this.exe) {
    const server = createServer()
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Could not allocate a test debugger port.')
    const port = address.port
    await new Promise<void>((done) => server.close(() => done()))
    this.process = spawn(executable, [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1'], {
      cwd: ROOT,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        ...process.env,
        ZE_TEST: '1',
        ZE_DATA_DIR: '',
        ZE_ADBLOCK_LISTS: this.site.url('/filters.txt'),
        ZE_DOWNLOADS_DIR: `${this.dataDir}/downloads`,
        ...extraEnv,
      },
    })
    const endpoint = await new Promise<string>((done, reject) => {
      let text = ''
      const timer = setTimeout(() => reject(new Error(`The native portable app did not expose its test CDP endpoint: ${text}`)), 30_000)
      this.process.once('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
      this.process.stderr?.on('data', (chunk: Buffer) => {
        text = (text + chunk.toString()).slice(-8000)
        const match = /DevTools listening on (ws:\/\/[^\s]+)/u.exec(text)
        if (match) {
          clearTimeout(timer)
          done(match[1])
        }
      })
    })
    this.browser = await chromium.connectOverCDP(endpoint)
    await expect.poll(() => this.pages().some((page) => page.url().startsWith('app://ui')), { timeout: 30_000 }).toBe(true)
    const ui = this.pages().find((page) => page.url().startsWith('app://ui'))
    if (!ui) throw new Error('The portable UI was not found.')
    this.ui = ui
    await this.ui.waitForSelector('[data-testid="welcome"], [data-testid="account-list"]', { timeout: 30_000 })
  }

  private pages() {
    if (!this.browser) throw new Error('The portable browser is not connected.')
    return this.browser.contexts().flatMap((context) => context.pages())
  }
  accountRow(name: string) {
    return this.ui.locator('[data-account-id]', { hasText: name })
  }
  addAccount(name: string, path: string) {
    return addAccountViaUi(this.ui, this.site, name, path)
  }
  signIn(page: Page, user: string) {
    return signInToTestSite(page, user)
  }
  identity(page: Page) {
    return readTestIdentity(page)
  }

  async selectAccount(name: string) {
    await this.accountRow(name).click()
    await expect(this.accountRow(name)).toHaveAttribute('aria-current', 'page')
  }

  async page(marker: string): Promise<Page> {
    await expect
      .poll(() => this.pages().some((page) => page.url().startsWith(this.site.origin) && page.url().includes(marker)), { timeout: 20_000 })
      .toBe(true)
    const page = this.pages().find((item) => item.url().startsWith(this.site.origin) && item.url().includes(marker))
    if (!page) throw new Error('The portable website page was not found.')
    await page.waitForLoadState('domcontentloaded')
    return page
  }

  async close() {
    closePortable(this.exe)
    if (this.browser?.isConnected()) await this.browser.close()
  }
}
