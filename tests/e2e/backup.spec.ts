import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ZeBridge } from '@core/ipc/contract'
import { expect, test, ZeApp } from './fixtures'
import { PICTURE } from './pictures'

/** Native file dialogs cannot be clicked by tests: both answer with this file. */
async function useFile(ze: ZeApp, file: string): Promise<void> {
  await ze.app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: target })
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [target] })
  }, file)
}

test('a new computer gets everything: pictures, settings and saved passwords from a protected export', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/signin?acct=A')
  await ze.accountRow('Account A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Edit account…' }).click()
  const edit = ze.ui.getByRole('dialog')
  await edit.locator('input[type="file"]').setInputFiles({ name: 'picture.png', mimeType: 'image/png', buffer: PICTURE })
  await edit.getByRole('button', { name: 'Save' }).click()
  const page = await ze.page('/signin?acct=A')
  await page.locator('#username').fill('alice')
  await page.locator('#password').fill('correct horse A')
  await page.locator('#submit').click()
  await ze.ui.getByTestId('prompt-bar').getByRole('button', { name: 'Save password' }).click()
  await expect(ze.ui.getByTestId('prompt-bar')).toHaveCount(0)

  const file = join(ze.dataDir, 'moving.json')
  await useFile(ze, file)
  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByRole('button', { name: 'Appearance' }).click()
  await ze.ui.getByRole('radio', { name: /Light/u }).click()
  await ze.ui.getByRole('button', { name: 'Backup and restore' }).click()
  await ze.ui.getByTestId('export-config').click()
  const exporting = ze.ui.getByRole('dialog')
  await expect(exporting).toContainText('Include 1 saved password')
  await exporting.getByLabel(/^File password/u).fill('short')
  await expect(exporting.getByTestId('export-confirm')).toBeDisabled()
  await exporting.getByLabel(/^File password/u).fill('moving day 2026')
  await exporting.getByLabel('Repeat the file password').fill('moving day 2026')
  await exporting.getByTestId('export-confirm').click()
  await expect.poll(() => existsSync(file)).toBe(true)
  const text = readFileSync(file, 'utf8')
  expect(text).not.toContain('correct horse')
  const exported = JSON.parse(text) as {
    version: number
    passwords: { count: number }
    config: { accounts: { avatar: { kind: string; src: string } }[]; settings: { theme: string } }
  }
  expect(exported.version).toBe(2)
  expect(exported.passwords.count).toBe(1)
  expect(exported.config.accounts[0].avatar.src).toMatch(/^data:image\/webp;base64,/u)
  expect(exported.config.settings.theme).toBe('light')

  // The new computer: a fresh installation starts at the welcome screen.
  const fresh = new ZeApp(mkdtempSync(join(tmpdir(), 'ze-e2e-')), site)
  await fresh.launch()
  try {
    await useFile(fresh, file)
    await fresh.ui.getByRole('button', { name: 'Import a configuration…' }).click()
    await fresh.ui.getByTestId('import-config').click()
    const preview = fresh.ui.getByTestId('import-preview')
    await expect(preview).toContainText('1 (protected by a file password)')
    await preview.getByLabel('File password').fill('not the file password')
    await preview.getByRole('button', { name: 'Replace current configuration…' }).click()
    await fresh.ui.getByTestId('confirm-import').click()
    await expect(fresh.ui.getByTestId('import-error')).toContainText('not correct')
    await expect(fresh.accountRow('Account A')).toHaveCount(0)

    await preview.getByLabel('File password').fill('moving day 2026')
    await preview.getByRole('button', { name: 'Replace current configuration…' }).click()
    await fresh.ui.getByTestId('confirm-import').click()
    await expect(fresh.accountRow('Account A').locator('img').first()).toHaveAttribute('src', exported.config.accounts[0].avatar.src)
    await expect(fresh.ui.locator('html')).not.toHaveClass(/dark/u)

    // The tab open when exporting is restored, not signed in (cookies never travel); the saved
    // password fills the sign-in form.
    const signin = await fresh.page('/account?acct=A')
    await signin.goto(site.url('/signin?acct=A'))
    await fresh.ui.getByTestId('login-button').click()
    await fresh.ui.getByRole('menuitem', { name: 'Fill alice' }).click()
    await expect(signin.locator('#password')).toHaveValue('correct horse A')
  } finally {
    await fresh.close()
    rmSync(fresh.dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})

test('a backup brings bookmarks with icons, open tabs and website permissions; restored bookmarks wait in “Imported” without a group', async ({
  ze,
  site,
}) => {
  await ze.addAccount('Account A', '/notify?acct=A')
  const page = await ze.page('/notify?acct=A')
  await page.locator('#ask').click()
  await ze.ui.getByTestId('prompt-allow').click()
  await expect(page.locator('#result')).toHaveText('granted')
  await ze.ui.getByRole('button', { name: 'New tab' }).click()
  await expect(ze.tabs()).toHaveCount(2)
  const icon =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR42mOQq7jznxLMMGrAqAGjBgwXAwBS3HEfXnXoBQAAAABJRU5ErkJggg=='
  await ze.ui.evaluate(
    async ({ links, icon: image }) => {
      const api = (window as typeof window & { ze: ZeBridge }).ze
      const groupId = (await api.invoke('state:get', {})).config!.groups[0].id
      await api.invoke('bookmarks:add', { parentId: null, title: 'Links', url: links, icon: image, groupId })
      const { bookmarkId } = await api.invoke('bookmarks:addFolder', { parentId: null, title: 'News', groupId })
      await api.invoke('bookmarks:add', { parentId: bookmarkId, title: 'Paper', url: links.replace('links', 'title') })
    },
    { links: site.url('/links?acct=A'), icon },
  )

  const file = join(ze.dataDir, 'everything.json')
  await useFile(ze, file)
  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByRole('button', { name: 'Backup and restore' }).click()
  await expect(ze.ui.getByTestId('not-exported')).toContainText('Cookies and website storage')
  await expect(ze.ui.getByTestId('not-exported')).toContainText('zoom levels')
  await ze.ui.getByTestId('export-config').click()
  await expect.poll(() => existsSync(file)).toBe(true)
  const exported = JSON.parse(readFileSync(file, 'utf8')) as {
    bookmarks: { title: string; icon?: string }[]
    tabs: Record<string, { tabs: { url: string }[]; active: number }>
    permissions: { permission: string; allow: boolean }[]
  }
  expect(exported.bookmarks.map((bookmark) => bookmark.title)).toEqual(['Links', 'News'])
  expect(exported.bookmarks[0].icon).toBe(icon)
  expect(Object.values(exported.tabs)[0].tabs).toHaveLength(2)
  expect(exported.permissions).toEqual([expect.objectContaining({ permission: 'notifications', allow: true })])

  const fresh = new ZeApp(mkdtempSync(join(tmpdir(), 'ze-e2e-')), site)
  await fresh.launch()
  try {
    await useFile(fresh, file)
    await fresh.ui.getByRole('button', { name: 'Import a configuration…' }).click()
    await fresh.ui.getByTestId('import-config').click()
    const preview = fresh.ui.getByTestId('import-preview')
    await expect(preview).toContainText('3 bookmarks and folders, added in a new folder “Imported”')
    await expect(preview).toContainText('2 tabs for accounts new on this computer')
    await expect(preview).toContainText('1 answer')
    await preview.getByRole('button', { name: 'Replace current configuration…' }).click()
    await fresh.ui.getByTestId('confirm-import').click()
    await expect(fresh.ui.getByRole('status')).toContainText(
      'Imported 1 account with 3 bookmarks and folders (in the folder “Imported”), 1 website permission.',
    )

    // The bookmarks wait in "Imported" without a group; given the group, they show on its bar.
    const bar = fresh.ui.getByTestId('bookmarks-bar')
    await expect(bar).toContainText('No bookmarks for')
    await fresh.ui.keyboard.press('Control+Shift+O')
    const tree = fresh.ui.getByTestId('bookmark-tree')
    await tree.getByRole('treeitem', { name: 'Imported' }).click()
    await fresh.ui.getByTestId('set-group').click()
    await fresh.ui.getByRole('option').nth(1).click()
    await fresh.ui.keyboard.press('Escape')
    await expect(bar.getByRole('button')).toHaveText(['Imported'])
    await bar.getByRole('button', { name: 'Imported', exact: true }).click()
    await expect(fresh.ui.getByRole('menuitem', { name: 'Links' }).locator('img')).toHaveAttribute('src', icon)
    await fresh.ui.keyboard.press('Escape')
    await expect(fresh.tabs()).toHaveCount(2)
    // The permission applies without asking again (the login itself never travels).
    const restored = await fresh.page('/notify?acct=A')
    await restored.locator('#ask').click()
    await expect(restored.locator('#result')).toHaveText('granted')
    await expect(fresh.ui.getByTestId('prompt-bar')).toBeHidden()

    // Restoring again: the account is here and keeps its tabs; the bookmarks go into "Imported".
    await fresh.ui.keyboard.press('Control+,')
    await fresh.ui.getByRole('button', { name: 'Backup and restore' }).click()
    await fresh.ui.getByTestId('import-config').click()
    await expect(preview).toContainText('added in a new folder “Imported”')
    await expect(preview).toContainText('tabs of 1 account already here stay as they are')
    await preview.getByRole('button', { name: 'Replace current configuration…' }).click()
    await fresh.ui.getByTestId('confirm-import').click()
    await expect(fresh.ui.getByRole('status')).toContainText('(in the folder “Imported (1)”)')
    await expect(bar.getByRole('button')).toHaveText(['Imported'])
    await expect(fresh.tabs()).toHaveCount(2)
  } finally {
    await fresh.close()
    rmSync(fresh.dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})
