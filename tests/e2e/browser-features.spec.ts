import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './fixtures'

function readMarkOfTheWeb(file: string): string {
  const literal = file.replace(/'/gu, "''")
  const command = `Get-Content -LiteralPath '${literal}' -Stream Zone.Identifier -ErrorAction SilentlyContinue`
  return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' }).stdout
}

test('downloads are saved with a unique name and listed in the toolbar', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  const page = await ze.page('acct=A')
  const folder = join(ze.dataDir, 'test-downloads')
  for (const name of ['ze-test-report.txt', 'ze-test-report (1).txt']) {
    await page.evaluate((url) => {
      location.href = url
    }, site.url('/download'))
    await expect.poll(() => existsSync(join(folder, name))).toBe(true)
  }
  expect(readFileSync(join(folder, 'ze-test-report.txt'), 'utf8')).toContain('Synthetic report')
  // Mark of the Web: Windows SmartScreen and Office treat the file as downloaded from the internet.
  await expect.poll(() => readMarkOfTheWeb(join(folder, 'ze-test-report.txt'))).toContain('ZoneId=3')
  await ze.ui.getByTestId('downloads-button').click()
  await expect(ze.ui.getByTestId('download-item')).toHaveCount(2)
  await ze.ui.keyboard.press('Escape')
})

test('file uploads work in web pages', async ({ ze }) => {
  await ze.addAccount('Account A', '/upload?acct=A')
  const page = await ze.page('/upload')
  const file = join(ze.dataDir, 'upload.txt')
  writeFileSync(file, 'x'.repeat(1234))
  await page.locator('#file').setInputFiles(file)
  await page.locator('#send').click()
  await expect(page.locator('#result')).toContainText('Received')
})

test('find in page, zoom and keyboard shortcuts work while the web page has focus', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.page('acct=A')
  await ze.addAccount('Account B', '/account?acct=B')
  await ze.page('acct=B')

  // Shortcuts pressed inside the page are handled by the app (Ctrl+T, Alt+1).
  await ze.pressInPage('acct=B', 'T', ['control'])
  await expect(ze.tabs()).toHaveCount(2)
  await ze.pressInPage('acct=B', '1', ['alt'])
  await expect(ze.accountRow('Account A')).toHaveAttribute('aria-current', 'page')

  await ze.pressInPage('acct=A', 'F', ['control'])
  const find = ze.ui.getByTestId('find-bar')
  await expect(find).toBeVisible()
  await find.getByRole('textbox', { name: 'Find in page' }).fill('localStorage')
  await expect(ze.ui.getByTestId('find-status')).toHaveText('1 of 1')
  await find.getByRole('textbox', { name: 'Find in page' }).press('Escape')
  await expect(find).toBeHidden()

  await ze.pressInPage('acct=A', '=', ['control'])
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('110%')
  await ze.pressInPage('acct=A', '0', ['control'])
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toBeHidden()
})

test('a crashed page shows a recovery screen and reloads; other accounts keep working', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.signIn(await ze.page('acct=A'), 'Alice')
  await ze.app.evaluate(({ webContents }) => {
    webContents
      .getAllWebContents()
      .find((contents) => contents.getURL().includes('acct=A'))
      ?.forcefullyCrashRenderer()
  })
  await expect(ze.ui.getByTestId('state-crashed')).toBeVisible()
  await ze.ui.getByRole('button', { name: 'Reload page' }).click()
  await expect(ze.ui.getByTestId('state-crashed')).toBeHidden()
  await expect
    .poll(() => ze.evaluateInView<string>('acct=A', 'document.querySelector("#status")?.textContent ?? ""'))
    .toBe('Signed in as Alice')
})

test('global adblock blocks listed requests in every account and can be switched off', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await expect(ze.ui.getByTestId('adblock-toggle')).toHaveAttribute('title', /blocked since start/u)
  const page = await ze.page('acct=A')
  await page.evaluate(() => {
    location.href = '/ads'
  })
  await expect(page.locator('#script-state')).toHaveText('blocked')
  await ze.ui.getByTestId('adblock-toggle').click()
  await expect(ze.ui.getByTestId('adblock-toggle')).toHaveAttribute('aria-pressed', 'false')
  await page.reload()
  await expect(page.locator('#script-state')).toHaveText('loaded')
})

test('an allowed permission is remembered per account and website, and can be revoked', async ({ ze }) => {
  await ze.addAccount('Account A', '/notify?acct=A')
  const page = await ze.page('/notify')
  await page.locator('#ask').click()
  await ze.ui.getByTestId('prompt-allow').click()
  await expect(page.locator('#result')).toHaveText('granted')

  await ze.restart()
  const again = await ze.page('/notify')
  await again.locator('#ask').click()
  await expect(again.locator('#result')).toHaveText('granted')
  await expect(ze.ui.getByTestId('prompt-bar')).toBeHidden()

  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByRole('button', { name: 'Website permissions' }).click()
  await expect(ze.ui.getByTestId('settings-page')).toContainText('Notifications')
  await ze.ui.getByRole('button', { name: 'Forget' }).click()
  await expect(ze.ui.getByTestId('settings-page')).toContainText('No remembered permissions')
})

test('notification pop-ups follow the account setting and the app-wide switch', async ({ ze }) => {
  await ze.addAccount('Account A', '/notify?acct=A')
  const page = await ze.page('/notify')
  await page.locator('#ask').click()
  await ze.ui.getByTestId('prompt-allow').click()
  await expect(page.locator('#result')).toHaveText('granted')
  const permission = () => page.evaluate(() => Notification.permission)

  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'Notifications' }).click()
  const accountSetting = ze.ui.getByRole('combobox', { name: 'Notifications for Account A' })
  // Waits until the previous list has closed: a click during its closing animation is lost.
  const choose = async (label: string) => {
    await expect(ze.ui.getByRole('listbox')).toBeHidden()
    await accountSetting.click()
    await ze.ui.getByRole('option', { name: label }).click()
    await expect(accountSetting).toHaveText(label)
  }
  await choose('Badge only, no pop-ups')
  // The website loses the permission it was given while pop-ups are off for the account.
  await expect.poll(permission).toBe('denied')

  await choose('Badge and pop-ups')
  await expect.poll(permission).toBe('granted')
  await ze.ui.getByRole('switch', { name: 'Show notifications from websites' }).click()
  await expect.poll(permission).toBe('denied')
})

test('configuration export and import: preview, confirmation, logins of kept accounts preserved', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.signIn(await ze.page('acct=A'), 'Alice')
  await ze.addAccount('Account B', '/account?acct=B')
  const file = join(ze.dataDir, 'exported.json')
  await ze.app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: target })
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [target] })
  }, file)

  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByRole('button', { name: 'Backup and restore' }).click()
  await ze.ui.getByTestId('export-config').click()
  await expect.poll(() => existsSync(file)).toBe(true)
  const exported = JSON.parse(readFileSync(file, 'utf8')) as { config: { accounts: { id: string; name: string }[] } }
  expect(exported.config.accounts.map((account) => account.name)).toEqual(['Account A', 'Account B'])
  expect(readFileSync(file, 'utf8')).not.toContain('Alice')

  // Edit the file: keep A (renamed), drop B.
  exported.config.accounts = [{ ...exported.config.accounts[0], name: 'Account A (restored)' }]
  writeFileSync(file, JSON.stringify(exported))
  await ze.ui.getByTestId('import-config').click()
  await expect(ze.ui.getByTestId('import-preview')).toContainText('Ready to import')
  await ze.ui.getByRole('button', { name: 'Replace current configuration…' }).click()
  await expect(ze.ui.getByRole('alertdialog')).toContainText('Account B')
  await ze.ui.getByTestId('confirm-import').click()
  await expect(ze.accountRow('Account A (restored)')).toBeVisible()
  await expect(ze.accountRow('Account B')).toHaveCount(0)
  expect(await ze.identity(await ze.page('acct=A'))).toEqual(['Alice', 'Alice', 'Alice'])
  await expect.poll(() => existsSync(join(ze.dataDir, 'backups'))).toBe(true)
})

test('Settings › Performance shows the memory of each awake account and can put one to sleep', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.page('acct=A')
  await ze.addAccount('Account B', '/account?acct=B')
  await ze.page('acct=B')
  const idA = await ze.accountRow('Account A').getAttribute('data-account-id')
  const idB = await ze.accountRow('Account B').getAttribute('data-account-id')

  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'Performance', exact: true }).click()
  const megabytes = async (testId: string) => Number((await ze.ui.getByTestId(testId).innerText()).replace(/[^0-9]/gu, ''))
  await expect(ze.ui.getByTestId(`memory-${idA}`)).toContainText('MB')
  await expect(ze.ui.getByTestId(`memory-${idB}`)).toContainText('MB')
  expect(await megabytes(`memory-${idA}`)).toBeGreaterThan(0)
  expect(await megabytes('memory-shared')).toBeGreaterThan(0)
  expect(await megabytes('memory-total')).toBeGreaterThanOrEqual(await megabytes(`memory-${idA}`))

  // Account B is active; account A can sleep and then no longer uses page memory.
  await expect(ze.ui.getByRole('button', { name: 'Put Account B to sleep' })).toBeDisabled()
  await ze.ui.getByRole('button', { name: 'Put Account A to sleep' }).click()
  await expect(ze.ui.getByTestId(`memory-${idA}`)).toHaveCount(0)
  await expect(ze.accountRow('Account A')).toContainText(/asleep|sleeping/iu)
})
