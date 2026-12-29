import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { ZeBridge } from '@core/ipc/contract'
import { expect, test, type ZeApp } from './fixtures'

const panel = (ze: ZeApp) => ze.ui.getByTestId('sign-in-check')
const listed = (ze: ZeApp, group: 'Not signed in' | 'Could not be checked') => panel(ze).getByRole('group', { name: group })
const windowCount = (ze: ZeApp) => ze.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)

async function openAccounts(ze: ZeApp) {
  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Manage accounts' }).click()
}

async function check(ze: ZeApp) {
  await panel(ze).getByRole('button', { name: 'Show accounts not signed in' }).click()
  await expect(panel(ze).getByTestId('sign-in-summary')).toContainText('Checked at', { timeout: 60_000 })
}

test('Settings lists the accounts that are not signed in; Open shows their website', async ({ ze, site }) => {
  test.setTimeout(120_000)
  await ze.addAccount('Signed in', '/account?acct=in')
  await ze.signIn(await ze.page('acct=in'), 'Alice')
  await ze.ui.evaluate(
    async ([url]) => {
      const { ze } = window as typeof window & { ze: ZeBridge }
      const state = await ze.invoke('state:get', {})
      await ze.invoke('account:update', { accountId: state.config!.accounts[0].id, patch: { homeUrl: url } })
    },
    [site.url('/members?acct=in')],
  )
  await ze.addAccount('Link only', '/home?acct=link')
  await ze.addAccount('Redirected', '/members?acct=redirect')
  await ze.addAccount('Late form', '/late?acct=late')
  await ze.addAccount('Forbidden', '/private?acct=private')
  await ze.addAccount('Broken', '/broken?acct=broken')
  // After a restart only the last account is awake; the others are checked without waking them.
  await ze.restart()
  await ze.page('acct=broken')
  const windows = await windowCount(ze)

  await openAccounts(ze)
  await check(ze)
  for (const name of ['Link only', 'Redirected', 'Late form', 'Forbidden']) await expect(listed(ze, 'Not signed in')).toContainText(name)
  await expect(listed(ze, 'Not signed in')).not.toContainText('Signed in')
  await expect(listed(ze, 'Not signed in').getByRole('button', { name: /^Open / })).toHaveCount(4)
  // Its page is open and shows the error: that must not count as an answer.
  await expect(listed(ze, 'Could not be checked')).toContainText('answered with an error (500)')
  await expect(panel(ze).getByTestId('sign-in-summary')).toContainText('4 accounts not signed in')
  await expect.poll(() => windowCount(ze)).toBe(windows)
  await expect(ze.accountRow('Link only')).toContainText('Sleeping')

  await listed(ze, 'Not signed in').getByRole('button', { name: 'Open Redirected' }).click()
  await expect(ze.ui.getByTestId('settings-page')).toBeHidden()
  await expect(ze.accountRow('Redirected')).toHaveAttribute('aria-current', 'page')
  const signIn = await ze.page('/signin')
  await signIn.locator('#username').fill('Bob')
  await signIn.locator('#password').fill('synthetic')
  await signIn.locator('#submit').click()
  await ze.page('/account')

  // Checked again on its own: it leaves the list, the others stay.
  await openAccounts(ze)
  await listed(ze, 'Not signed in').getByRole('button', { name: 'Check Redirected again' }).click()
  await expect(panel(ze).getByTestId('sign-in-summary')).toContainText('3 accounts not signed in', { timeout: 30_000 })
  await expect(listed(ze, 'Not signed in')).not.toContainText('Redirected')
})

test('the check uses the open page of an awake account and explains what could not be checked', async ({ ze, site }) => {
  test.setTimeout(120_000)
  await ze.addAccount('Awake', '/home?acct=awake')
  await ze.page('acct=awake')
  await ze.addAccount('Broken', '/broken?acct=broken')
  await ze.page('acct=broken')
  await ze.addAccount('File', '/download?acct=file')
  await ze.restart()
  await ze.selectAccount('Broken')
  await ze.selectAccount('Awake')
  await ze.page('acct=awake')
  const loads = () => site.requests.filter((request) => request.path.includes('acct=awake')).length
  const before = loads()

  await openAccounts(ze)
  await check(ze)
  await expect(listed(ze, 'Not signed in')).toContainText('Awake')
  expect(loads()).toBe(before)
  await expect(listed(ze, 'Could not be checked')).toContainText('downloads a file')
  const downloads = join(ze.dataDir, 'test-downloads')
  const saved = existsSync(downloads) ? readdirSync(downloads).length : 0
  site.requests.length = 0
  await panel(ze).getByRole('button', { name: 'Check File again' }).click()
  await expect.poll(() => site.requests.some((request) => request.path.includes('acct=file'))).toBe(true)
  await expect(panel(ze).getByTestId('sign-in-summary')).toContainText('Checked at')
  expect(existsSync(downloads) ? readdirSync(downloads).length : 0).toBe(saved)
})

test('a hidden page of the check asks nothing, opens nothing and gets no passkeys; deleting its account removes its data', async ({
  ze,
  site,
}) => {
  test.setTimeout(120_000)
  await ze.addAccount('Pushy', '/pushy?acct=pushy')
  await ze.addAccount('Slow', '/slow?ms=15000&acct=slow')
  await ze.addAccount('Shown', '/account?acct=shown')
  await ze.restart()
  // Ordinary pages have passkeys; the hidden page below must not.
  expect(await (await ze.page('acct=shown')).evaluate(() => 'PublicKeyCredential' in window)).toBe(true)
  site.requests.length = 0
  const ids = await ze.ui.evaluate(async () => {
    const state = await (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {})
    return Object.fromEntries(state.config!.accounts.map((account) => [account.name, account.id]))
  })
  const windows = await windowCount(ze)

  await openAccounts(ze)
  await panel(ze).getByRole('button', { name: 'Show accounts not signed in' }).click()
  await expect.poll(() => site.requests.some((request) => request.path.includes('acct=slow'))).toBe(true)
  await expect.poll(() => site.requests.some((request) => request.path.includes('passkeys=false'))).toBe(true)
  const state = () => ze.ui.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
  expect((await state()).prompts).toEqual([])
  expect(site.requests.some((request) => request.path.includes('/popup'))).toBe(false)

  await ze.ui.evaluate((accountId) => (window as typeof window & { ze: ZeBridge }).ze.invoke('account:delete', { accountId }), ids.Slow)
  await expect(panel(ze).getByTestId('sign-in-summary')).toContainText('Checked at', { timeout: 30_000 })
  expect((await state()).prompts).toEqual([])
  expect((await state()).signInCheck).toMatchObject({ total: 2, checked: 2 })
  await expect.poll(() => windowCount(ze)).toBe(windows)

  await ze.restart()
  expect(existsSync(join(ze.dataDir, 'browser', 'Partitions', ids.Slow))).toBe(false)
})

test('quitting during a check closes the app normally', async ({ ze, site }) => {
  await ze.addAccount('Slow', '/slow?ms=20000&acct=slow')
  await ze.addAccount('Shown', '/account?acct=shown')
  await ze.restart()
  await ze.page('acct=shown')
  site.requests.length = 0
  await openAccounts(ze)
  await panel(ze).getByRole('button', { name: 'Show accounts not signed in' }).click()
  await expect.poll(() => site.requests.some((request) => request.path.includes('acct=slow'))).toBe(true)
  await ze.restart()
  await expect(ze.accountRow('Slow')).toBeVisible()
})
