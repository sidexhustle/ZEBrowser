import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

    // Not signed in (cookies never travel), but the saved password fills the sign-in form.
    const signin = await fresh.page('/signin?acct=A')
    await fresh.ui.getByTestId('login-button').click()
    await fresh.ui.getByRole('menuitem', { name: 'Fill alice' }).click()
    await expect(signin.locator('#password')).toHaveValue('correct horse A')
  } finally {
    await fresh.close()
    rmSync(fresh.dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})
