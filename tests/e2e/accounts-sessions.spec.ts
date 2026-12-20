import { closeSync, existsSync, openSync, readdirSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import type { ZeBridge } from '@core/ipc/contract'
import { expect, test } from './fixtures'

/**
 * The core promise of ZE Browser: several accounts of the same website, each with its own
 * persistent login, switched with one click — verified in the real desktop app.
 */
test('accounts keep independent, persistent logins and switch with one click', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  const pageA = await ze.page('acct=A')
  await ze.signIn(pageA, 'Alice')

  await ze.addAccount('Account B', '/account?acct=B')
  const pageB = await ze.page('acct=B')
  // Same website, different account: nothing from Alice's session is visible.
  expect(await ze.identity(pageB)).toEqual(['-', '-', '-'])
  await ze.signIn(pageB, 'Bob')
  expect(await ze.identity(pageB)).toEqual(['Bob', 'Bob', 'Bob'])

  // One click back to A: the loaded page is shown again without reloading it.
  await pageA.evaluate(() => {
    ;(window as unknown as { marker: string }).marker = 'kept'
  })
  await ze.selectAccount('Account A')
  await expect.poll(async () => (await ze.visibleUrls()).map((url) => new URL(url).search)).toEqual(['?acct=A'])
  expect(await pageA.evaluate(() => (window as unknown as { marker?: string }).marker)).toBe('kept')
  expect(await ze.identity(pageA)).toEqual(['Alice', 'Alice', 'Alice'])
  await expect(ze.ui.getByTestId('active-account-chip')).toContainText('Account A')

  // Signing out of B leaves A signed in.
  await ze.selectAccount('Account B')
  await pageB.locator('#logout').click()
  await expect(pageB.locator('#status')).toHaveText('Not signed in')
  await pageA.reload()
  expect(await ze.identity(pageA)).toEqual(['Alice', 'Alice', 'Alice'])
  await ze.signIn(pageB, 'Bob')

  // Restart: logins survive; only the start-up account is loaded (lazy loading).
  await ze.restart()
  await expect(ze.accountRow('Account B')).toHaveAttribute('aria-current', 'page')
  const restoredB = await ze.page('acct=B')
  expect(await ze.identity(restoredB)).toEqual(['Bob', 'Bob', 'Bob'])
  expect(ze.webPages().some((page) => page.url().includes('acct=A'))).toBe(false)
  await ze.selectAccount('Account A')
  const restoredA = await ze.page('acct=A')
  expect(await ze.identity(restoredA)).toEqual(['Alice', 'Alice', 'Alice'])
})

test('links opened in new tabs and sign-in popups stay in the same account session', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  const account = await ze.page('acct=A')
  await ze.signIn(account, 'Alice')
  await ze.addAccount('Account B', '/account?acct=B')
  await ze.signIn(await ze.page('acct=B'), 'Bob')
  await ze.selectAccount('Account A')

  await account.locator('#links').click()
  const links = await ze.page('/links?acct=A')

  // target=_blank → new tab of the same account, same login.
  await links.locator('#blank').click()
  const blank = await ze.page('from=blank')
  expect(await ze.identity(blank)).toEqual(['Alice', 'Alice', 'Alice'])
  await expect(ze.tabs()).toHaveCount(2)

  // window.open without window features → also a tab, with a working opener.
  await ze.ui.getByTestId('tab-strip').getByRole('tab').first().click()
  await links.locator('#open-tab').click()
  const opened = await ze.page('from=open')
  expect(await ze.identity(opened)).toEqual(['Alice', 'Alice', 'Alice'])
  await expect(ze.tabs()).toHaveCount(3)

  // A sign-in popup (window features) opens as a popup window in the same session and can
  // report back to its opener — what "Sign in with …" flows rely on.
  await ze.ui.getByTestId('tab-strip').getByRole('tab').first().click()
  await links.locator('#open-popup').click()
  const popup = await ze.page('/popup')
  await expect(popup.locator('#has-opener')).toHaveText('true')
  expect(await ze.identity(popup)).toEqual(['Alice', 'Alice', 'Alice'])
  // The button closes the popup itself; Playwright can see the window disappear during its click.
  const closed = popup.waitForEvent('close')
  await popup
    .locator('#finish')
    .click()
    .catch((error: unknown) => {
      if (!popup.isClosed()) throw error
    })
  await closed
  await expect(links.locator('#popup-result')).toHaveText('popup user: Alice')
  await expect.poll(() => ze.webPages().some((page) => page.url().includes('/popup'))).toBe(false)
})

test('sleeping frees an account’s pages; one click wakes it, still signed in', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.signIn(await ze.page('acct=A'), 'Alice')
  await ze.addAccount('Account B', '/account?acct=B')
  await ze.page('acct=B')

  await ze.accountRow('Account A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Sleep now' }).click()
  await expect(ze.accountRow('Account A')).toContainText('Sleeping')
  await expect.poll(() => ze.webPages().some((page) => page.url().includes('acct=A'))).toBe(false)

  await ze.selectAccount('Account A')
  const woken = await ze.page('acct=A')
  expect(await ze.identity(woken)).toEqual(['Alice', 'Alice', 'Alice'])
})

test('deleting an account removes its login data but keeps other accounts', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.signIn(await ze.page('acct=A'), 'Alice')
  await ze.addAccount('Account B', '/account?acct=B')
  await ze.signIn(await ze.page('acct=B'), 'Bob')
  const idB = await ze.accountRow('Account B').getAttribute('data-account-id')
  expect(idB).toBeTruthy()
  const folderB = join(ze.dataDir, 'browser', 'Partitions', idB!)
  expect(existsSync(folderB)).toBe(true)

  await ze.accountRow('Account B').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Delete account…' }).click()
  await ze.ui.getByRole('alertdialog').getByRole('button', { name: 'Delete account' }).click()
  await expect(ze.accountRow('Account B')).toHaveCount(0)
  await expect(ze.accountRow('Account A')).toHaveAttribute('aria-current', 'page')

  // Files of a session used in this run stay locked until exit; they are removed at the next start.
  await ze.restart()
  await expect.poll(() => existsSync(folderB)).toBe(false)
  expect(await ze.identity(await ze.page('acct=A'))).toEqual(['Alice', 'Alice', 'Alice'])
})

test('clearing one account’s website data: the cache keeps the login, everything signs out only that account', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.signIn(await ze.page('acct=A'), 'Alice')
  await ze.addAccount('Account B', '/account?acct=B')
  await ze.signIn(await ze.page('acct=B'), 'Bob')
  await ze.selectAccount('Account A')

  const clear = async (button: 'clear-cache' | 'clear-everything') => {
    await ze.accountRow('Account A').click({ button: 'right' })
    await ze.ui.getByRole('menuitem', { name: 'Clear website data…' }).click()
    await ze.ui.getByTestId(button).click()
    await expect(ze.ui.getByTestId('clear-data-dialog')).toHaveCount(0)
  }

  await clear('clear-cache')
  await ze.ui.getByRole('button', { name: 'Reload' }).click()
  await expect.poll(() => ze.identity(ze.webPages().find((page) => page.url().includes('acct=A'))!)).toEqual(['Alice', 'Alice', 'Alice'])

  // Its open page reloads by itself and shows the signed-out state.
  await clear('clear-everything')
  await expect.poll(() => ze.identity(ze.webPages().find((page) => page.url().includes('acct=A'))!)).toEqual(['-', '-', '-'])
  await expect(ze.accountRow('Account A')).toBeVisible()

  await ze.selectAccount('Account B')
  expect(await ze.identity(await ze.page('acct=B'))).toEqual(['Bob', 'Bob', 'Bob'])

  await ze.restart()
  await ze.selectAccount('Account A')
  expect(await ze.identity(await ze.page('acct=A'))).toEqual(['-', '-', '-'])
  await ze.selectAccount('Account B')
  expect(await ze.identity(await ze.page('acct=B'))).toEqual(['Bob', 'Bob', 'Bob'])
})

test('duplicating an account copies its setup and remembered permissions, never its login or saved passwords', async ({ ze, site }) => {
  await ze.addAccount('Shop', '/signin?acct=A')
  const original = await ze.page('/signin?acct=A')
  await original.locator('#username').fill('alice')
  await original.locator('#password').fill('password A')
  await original.locator('#submit').click()
  await original.waitForURL(/\/account/u)
  const bar = ze.ui.getByTestId('prompt-bar')
  await expect(bar).toContainText('Save the password for alice')
  await bar.getByRole('button', { name: 'Save password' }).click()
  await expect(bar).toHaveCount(0)
  await original.goto(site.url('/notify?acct=A'))
  await original.locator('#ask').click()
  await ze.ui.getByTestId('prompt-allow').click()
  await expect(original.locator('#result')).toHaveText('granted')
  const originalId = (await ze.accountRow('Shop').getAttribute('data-account-id'))!
  const originalRow = ze.ui.locator(`[data-account-id="${originalId}"]`)
  await originalRow.click({ button: 'right' })
  await ze.ui.getByRole('menuitemcheckbox', { name: 'Never sleep' }).click()

  await originalRow.click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Duplicate account' }).click()
  const copyRow = ze.accountRow('Shop (copy)')
  await expect(copyRow).toHaveAttribute('aria-current', 'page')
  const copyId = (await copyRow.getAttribute('data-account-id'))!
  const rowOrder = () =>
    ze.ui
      .getByTestId('account-list')
      .locator('button[data-account-id]')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-account-id')))
  expect(await rowOrder()).toEqual([originalId, copyId])

  // A new session at the home page: no saved password, signed out.
  const copy = await ze.page('/signin?acct=A')
  await ze.ui.getByTestId('login-button').click()
  await expect(ze.ui.getByRole('menuitem', { name: 'No saved password for this account' })).toBeVisible()
  await ze.ui.keyboard.press('Escape')
  await copy.goto(site.url('/account?acct=A'))
  expect(await ze.identity(copy)).toEqual(['-', '-', '-'])
  // The remembered answer applies without asking.
  await copy.goto(site.url('/notify?acct=A'))
  await copy.locator('#ask').click()
  await expect(copy.locator('#result')).toHaveText('granted')
  await expect(bar).toBeHidden()

  const state = await ze.ui.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
  const source = state.config!.accounts.find((account) => account.id === originalId)!
  const duplicate = state.config!.accounts.find((account) => account.id === copyId)!
  expect(duplicate).toEqual({ ...source, id: copyId, name: 'Shop (copy)', color: duplicate.color })
  expect(duplicate.color).not.toBe(source.color)
  expect(duplicate.neverSleep).toBe(true)
  const answers = (accountId: string) =>
    state.permissions
      .filter((answer) => answer.accountId === accountId)
      .map(({ origin, permission, allow }) => ({ origin, permission, allow }))
  expect(answers(copyId)).toEqual([{ origin: site.origin, permission: 'notifications', allow: true }])
  expect(answers(originalId)).toEqual(answers(copyId))
  expect(state.logins.map((login) => login.accountId)).toEqual([originalId])

  // The original is still signed in.
  await originalRow.click()
  await original.goto(site.url('/account?acct=A'))
  await expect(original.locator('#cookie-user')).toHaveText('alice')

  await ze.restart()
  await expect(ze.accountRow('Shop (copy)')).toBeVisible()
  expect(await rowOrder()).toEqual([originalId, copyId])
  const restored = await ze.ui.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
  expect(restored.config!.accounts.find((account) => account.id === copyId)).toEqual(duplicate)
  expect(restored.permissions.filter((answer) => answer.accountId === copyId)).toHaveLength(1)
})

test('tabs: open, switch, close and reopen; address bar navigation and errors', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.page('acct=A')
  await ze.ui.getByRole('button', { name: 'New tab' }).click()
  await expect(ze.tabs()).toHaveCount(2)

  const address = ze.ui.getByTestId('address-field')
  await address.getByRole('button', { name: /^Address:/u }).click()
  await address.getByRole('textbox', { name: 'Address' }).fill(site.url('/title?count=3&acct=A'))
  await address.getByRole('textbox', { name: 'Address' }).press('Enter')
  await ze.page('/title')
  // Unread count from the page title "(3) Inbox".
  await expect(ze.accountRow('Account A')).toContainText('3')

  await address.getByRole('button', { name: /^Address:/u }).click()
  await address.getByRole('textbox', { name: 'Address' }).fill('not an address')
  await address.getByRole('textbox', { name: 'Address' }).press('Enter')
  await expect(ze.ui.getByTestId('state-invalid-url')).toBeVisible()

  await ze.tabs().nth(1).hover()
  await ze.closeTabButton(1).click()
  await expect(ze.tabs()).toHaveCount(1)
  await ze.ui.keyboard.press('Control+Shift+T')
  await expect(ze.tabs()).toHaveCount(2)

  await address.getByRole('button', { name: /^Address:/u }).click()
  await address.getByRole('textbox', { name: 'Address' }).fill('http://127.0.0.1:9/unreachable')
  await address.getByRole('textbox', { name: 'Address' }).press('Enter')
  await expect(ze.ui.getByTestId('state-unavailable')).toBeVisible()
})

test('a damaged settings file is replaced by the latest automatic copy; logins are kept', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.signIn(await ze.page('acct=A'), 'Alice')
  // Closing the app copies the settings that changed during the session.
  await ze.close()
  expect(readdirSync(join(ze.dataDir, 'backups', 'automatic')).filter((name) => name.endsWith('.db')).length).toBeGreaterThan(0)

  // A disk fault overwrites the start of the settings file.
  const fd = openSync(join(ze.dataDir, 'application.db'), 'r+')
  writeSync(fd, Buffer.alloc(100, 0x5a), 0, 100, 0)
  closeSync(fd)

  // The user answers "Restore this copy" (native dialog; answered through the test switch).
  await ze.launch({ ZE_TEST_RECOVERY: 'restore' })
  await expect(ze.accountRow('Account A')).toBeVisible()
  expect(await ze.identity(await ze.page('acct=A'))).toEqual(['Alice', 'Alice', 'Alice'])
  expect(readdirSync(join(ze.dataDir, 'backups', 'damaged'))).toHaveLength(1)
})
