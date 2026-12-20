import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from '@playwright/test'
import { ZeApp, ROOT } from '../e2e/fixtures'
import { startTestSite } from '../test-site/server'

const OUT = join(ROOT, 'docs', 'screenshots')

/** Synthetic workspace: several accounts per website (names only; these accounts stay asleep). */
const GROUPS = [
  {
    id: 'grp-social',
    key: 'social',
    name: 'Social',
    site: 'x',
    url: 'https://x.com/',
    names: ['Personal', 'Business', 'Marketplace', 'Gaming', 'Community', 'Secondary'],
  },
  {
    id: 'grp-forum',
    key: 'forum',
    name: 'Forum',
    site: 'custom:forum.example',
    url: 'https://forum.example/',
    names: ['Main', 'Technology', 'Investment', 'Entertainment', 'Discussion', 'Secondary'],
  },
]
const COLORS = ['blue', 'indigo', 'teal', 'orange', 'pink', 'slate', 'green', 'cyan', 'amber', 'violet', 'red', 'lime']

function seed(dataDir: string, origin: string) {
  mkdirSync(dataDir, { recursive: true })
  const db = new DatabaseSync(join(dataDir, 'application.db'))
  db.exec(
    readFileSync(join(ROOT, 'src/infrastructure/persistence/migrations/0000_initial.sql'), 'utf8').replaceAll(
      '--> statement-breakpoint',
      '',
    ),
  )
  db.exec('PRAGMA user_version = 1')
  const group = db.prepare('INSERT INTO groups (id, position, name, collapsed) VALUES (?, ?, ?, 0)')
  const account = db.prepare(
    'INSERT INTO accounts (id, group_id, position, name, home_url, site_id, color, avatar, icon, never_sleep, notifications) VALUES (?, ?, ?, ?, ?, ?, ?, \'{"kind":"initials"}\', NULL, ?, \'all\')',
  )
  const tab = db.prepare('INSERT INTO tabs (id, account_id, position, url, title, active) VALUES (?, ?, ?, ?, ?, ?)')
  let position = 0
  GROUPS.forEach((entry, groupIndex) => {
    group.run(entry.id, groupIndex, entry.name)
    entry.names.forEach((name, index) => {
      const id = `acc-${entry.key}-${index + 1}`
      account.run(id, entry.id, position, name, entry.url, entry.site, COLORS[(position * 5) % COLORS.length], index === 0 ? 1 : 0)
      tab.run(`tab-${id}`, id, 0, entry.url, entry.name, 1)
      position += 1
    })
  })
  group.run('grp-other', 2, 'Other')
  account.run('acc-instagram-1', 'grp-other', position++, 'Photography', 'https://instagram.com/', 'instagram', 'pink', 0)
  account.run('acc-linkedin-1', 'grp-other', position++, 'Career', 'https://linkedin.com/', 'linkedin', 'indigo', 0)
  account.run('acc-demo', 'grp-other', position++, 'Test website (local)', `${origin}/account?acct=demo`, 'custom:127.0.0.1', 'green', 0)
  tab.run('tab-demo-1', 'acc-demo', 0, `${origin}/account?acct=demo`, 'Test account page', 0)
  tab.run('tab-demo-2', 'acc-demo', 1, `${origin}/links?acct=demo`, 'Links', 1)
  tab.run('tab-demo-3', 'acc-demo', 2, `${origin}/title?count=3&acct=demo`, '(3) Inbox', 0)
  const meta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)')
  meta.run('initialized', '1')
  meta.run('lastAccountId', 'acc-demo')
  db.close()
}

/** The main window, or the window of a tab shown in its own window. */
type Which = 'main' | 'tab'

async function capture(ze: ZeApp, name: string, size?: { width: number; height: number }, which: Which = 'main') {
  if (size) {
    await ze.app.evaluate(
      ({ BrowserWindow }, { width, height, which }) => {
        const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('window=tab') === (which === 'tab'))!
        window.unmaximize()
        window.setContentSize(width, height)
        window.center()
      },
      { ...size, which },
    )
    await ze.ui.waitForTimeout(700)
  }
  await ze.ui.waitForTimeout(400)
  const png = await ze.app.evaluate(async ({ BrowserWindow, desktopCapturer, screen }, which) => {
    const window = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().includes('window=tab') === (which === 'tab'))!
    const bounds = window.getBounds()
    const scale = screen.getDisplayMatching(bounds).scaleFactor
    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: { width: Math.round(bounds.width * scale), height: Math.round(bounds.height * scale) },
    })
    const source = sources.find((item) => item.id === window.getMediaSourceId())
    return source ? source.thumbnail.toPNG().toString('base64') : null
  }, which)
  expect(png, `capture of ${name}`).toBeTruthy()
  writeFileSync(join(OUT, `desktop-${name}.png`), Buffer.from(png!, 'base64'))
}

test('capture the desktop app', async () => {
  mkdirSync(OUT, { recursive: true })
  const site = await startTestSite()
  // Inside the repository (git-ignored) so screenshots never show a personal user folder.
  mkdirSync(join(ROOT, '.local'), { recursive: true })
  const dataDir = mkdtempSync(join(ROOT, '.local', 'visual-data-'))
  seed(dataDir, site.origin)
  const ze = new ZeApp(dataDir, site)
  try {
    await ze.launch()
    await ze.page('/links?acct=demo')
    await ze.ui.waitForTimeout(1500)
    await capture(ze, 'main-1920x1080', { width: 1920, height: 1080 })
    await capture(ze, 'main-1366x768', { width: 1366, height: 768 })
    await capture(ze, 'main-2560x1440', { width: 2560, height: 1440 })

    await ze.app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0]
      window.setContentSize(1600, 900)
      window.center()
    })
    await (await ze.page('/links?acct=demo')).locator('#mailto').evaluate((link: HTMLAnchorElement) => link.click())
    await expect(ze.ui.getByTestId('prompt-bar')).toBeVisible()
    await capture(ze, 'prompt-external-link')
    await ze.ui.getByTestId('prompt-block').click()

    // Saved passwords: the question after a sign-in and the key in the toolbar (synthetic login).
    const signin = await ze.page('/links?acct=demo')
    await signin.goto(site.url('/signin?acct=demo'))
    await signin.locator('#username').fill('demo@example.com')
    await signin.locator('#password').fill('synthetic password')
    await signin.locator('#submit').click()
    await expect(ze.ui.getByTestId('prompt-bar')).toContainText('Save the password')
    await capture(ze, 'prompt-save-password')
    await ze.ui.getByTestId('prompt-allow').click()
    await signin.goto(site.url('/signin?acct=demo'))
    await ze.ui.getByTestId('login-button').click()
    await capture(ze, 'login-fill-menu')
    await ze.ui.keyboard.press('Escape')
    await signin.goto(site.url('/links?acct=demo'))

    await ze.accountRow('Business').click({ button: 'right' })
    await capture(ze, 'account-menu')
    await ze.ui.keyboard.press('Escape')

    await ze.accountRow('Test website (local)').click({ button: 'right' })
    await ze.ui.getByRole('menuitem', { name: 'Clear website data…' }).click()
    await expect(ze.ui.getByTestId('clear-data-dialog')).toBeVisible()
    await capture(ze, 'clear-website-data')
    await ze.ui.keyboard.press('Escape')

    await ze.ui.keyboard.press('Control+,')
    await capture(ze, 'settings-general')
    await ze.ui.getByRole('button', { name: 'Privacy and adblocking' }).click()
    await capture(ze, 'settings-privacy')
    await ze.ui.getByRole('button', { name: 'Backup and restore' }).click()
    await capture(ze, 'settings-backup')
    await ze.ui.getByRole('button', { name: 'Passwords', exact: true }).click()
    await ze.ui.getByRole('button', { name: 'Show the password for demo@example.com' }).click()
    await expect(ze.ui.getByTestId('login-password')).toBeVisible()
    await capture(ze, 'settings-passwords')
    await ze.ui.getByRole('button', { name: 'About' }).click()
    await capture(ze, 'settings-about')
    await ze.ui.getByRole('button', { name: 'Performance' }).click()
    await expect(ze.ui.getByTestId('memory-total')).toBeVisible()
    await capture(ze, 'settings-performance')
    await ze.ui.getByRole('button', { name: 'Appearance' }).click()
    await ze.ui.getByRole('radio', { name: 'Light' }).click()
    await ze.ui.keyboard.press('Escape')
    await capture(ze, 'main-light')
    await ze.ui.keyboard.press('Control+,')
    await ze.ui.getByRole('radio', { name: 'Dark' }).click()
    await ze.ui.keyboard.press('Escape')

    await ze.ui.getByRole('button', { name: 'Add account' }).first().click()
    await capture(ze, 'add-account')
    await ze.ui.keyboard.press('Escape')

    await ze.pressInPage('acct=demo', 'F', ['control'])
    await ze.ui.getByRole('textbox', { name: 'Find in page' }).fill('popup')
    await capture(ze, 'find-in-page')
    await ze.ui.keyboard.press('Escape')

    // A tab in its own window (second monitor): the tab's menu, then the tab window itself.
    await ze.ui.getByRole('tab', { name: /Links/u }).click({ button: 'right' })
    await expect(ze.ui.getByRole('menuitem', { name: 'Move to new window' })).toBeVisible()
    await capture(ze, 'tab-menu')
    await ze.ui.getByRole('menuitem', { name: 'Move to new window' }).click()
    const tabWindow = await ze.tabWindow()
    await capture(ze, 'tab-window', { width: 1280, height: 800 }, 'tab')
    await ze.ui.getByRole('tab', { name: /Links/u }).click()
    await expect(ze.ui.getByTestId('state-in-own-window')).toBeVisible()
    await capture(ze, 'tab-in-own-window')
    await tabWindow.getByTestId('move-back').click()
    await expect.poll(() => ze.tabWindowCount()).toBe(0)

    await ze.ui.getByRole('separator', { name: 'Resize sidebar' }).focus()
    for (let index = 0; index < 12; index += 1) await ze.ui.keyboard.press('Shift+ArrowLeft')
    await capture(ze, 'narrow-sidebar')
  } finally {
    await ze.app.close().catch(() => {})
    await site.close()
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})
