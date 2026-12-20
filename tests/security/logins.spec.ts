import type { Page } from '@playwright/test'
import { expect, test, type ZeApp } from '../e2e/fixtures'

/**
 * Saved passwords: a password is filled only into the exact website and account it was saved
 * for, only into the page that is shown, and only when the user asks in the app's toolbar.
 */

async function saveLogin(ze: ZeApp, page: Page, user: string, password: string): Promise<void> {
  await page.locator('#username').fill(user)
  await page.locator('#password').fill(password)
  await page.locator('#submit').click()
  await page.waitForURL(/\/account/u)
  await ze.ui.getByTestId('prompt-bar').getByRole('button', { name: 'Save password' }).click()
  await expect(ze.ui.getByTestId('prompt-bar')).toHaveCount(0)
}

/** Calls the app's own bridge from its UI (what a compromised or buggy UI could do). */
function invoke(ui: Page, command: string, payload: unknown): Promise<string> {
  return ui.evaluate(
    ([name, data]) =>
      (window as unknown as { ze: { invoke: (command: string, payload: unknown) => Promise<unknown> } }).ze.invoke(name, data).then(
        () => 'ok',
        (error: Error) => error.message,
      ),
    [command, payload] as const,
  )
}

interface StateView {
  logins: { id: string; accountId: string }[]
  runtime: { activeAccountId: string; sessions: Record<string, { activeTabId: string }> }
}
const state = (ui: Page) =>
  ui.evaluate(() => (window as unknown as { ze: { invoke: (c: string, p: unknown) => Promise<StateView> } }).ze.invoke('state:get', {}))

test('a saved password is never given to another website, another account or a page that is not shown', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/signin?acct=A')
  const page = await ze.page('/signin?acct=A')
  await saveLogin(ze, page, 'alice', 'secret for A 1')
  const before = await state(ze.ui)
  // The state pushed to the app's UI never carries a password, not even after it was shown.
  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'Passwords', exact: true }).click()
  await ze.ui.getByRole('button', { name: 'Show the password for alice' }).click()
  await expect(ze.ui.getByTestId('login-password')).toHaveText('secret for A 1')
  expect(JSON.stringify(await state(ze.ui))).not.toContain('secret for A 1')
  await ze.ui.keyboard.press('Escape')
  const login = before.logins[0]
  const accountA = login.accountId
  const tabA = before.runtime.sessions[accountA].activeTabId

  // Same server, other origin (localhost instead of 127.0.0.1): not offered, refused when asked directly.
  await page.goto(site.url('/signin?acct=A').replace('127.0.0.1', 'localhost'))
  await ze.ui.getByTestId('login-button').click()
  await expect(ze.ui.getByTestId('login-fill')).toHaveCount(0)
  await ze.ui.keyboard.press('Escape')
  expect(await invoke(ze.ui, 'logins:fill', { accountId: accountA, tabId: tabA, loginId: login.id })).toContain(
    'This page is not 127.0.0.1',
  )
  await expect(page.locator('#password')).toHaveValue('')

  // Another account on the same website.
  await ze.addAccount('Account B', '/signin?acct=B')
  const pageB = await ze.page('/signin?acct=B')
  const after = await state(ze.ui)
  const accountB = after.runtime.activeAccountId
  const tabB = after.runtime.sessions[accountB].activeTabId
  expect(await invoke(ze.ui, 'logins:fill', { accountId: accountB, tabId: tabB, loginId: login.id })).toContain(
    'does not belong to this account',
  )
  await expect(pageB.locator('#password')).toHaveValue('')

  // Account A's page is no longer shown.
  expect(await invoke(ze.ui, 'logins:fill', { accountId: accountA, tabId: tabA, loginId: login.id })).toContain(
    'Open the website in this account first',
  )
  expect(await invoke(ze.ui, 'logins:saveFromPage', { accountId: accountA, tabId: tabA })).toContain(
    'Open the website in this account first',
  )
})

test('page scripts cannot fake a sign-in, framed sign-in forms are ignored, and pages see no login bridge', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/signin?acct=A')
  const page = await ze.page('/signin?acct=A')
  // Events created by the page's own script are not user actions.
  await page.evaluate(() => {
    const user = document.querySelector<HTMLInputElement>('#username')!
    const password = document.querySelector<HTMLInputElement>('#password')!
    user.value = 'mallory'
    password.value = 'planted password'
    document.querySelector('#signin')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    password.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  await page.waitForTimeout(700)
  await expect(ze.ui.getByTestId('prompt-bar')).toHaveCount(0)

  // A sign-in form inside a frame: no question and no toolbar key (only the page itself counts).
  await page.goto(site.url('/signin-frame?acct=A'))
  const frame = page.frameLocator('#frame')
  await frame.locator('#username').fill('frank')
  await frame.locator('#password').fill('framed password')
  await frame.locator('#submit').click()
  await page.waitForTimeout(700)
  await expect(ze.ui.getByTestId('prompt-bar')).toHaveCount(0)
  await expect(ze.ui.getByTestId('login-button')).toHaveCount(0)

  expect(
    await page.evaluate(() => ({
      require: typeof (window as unknown as { require?: unknown }).require,
      ipc: Object.keys(window).filter((key) => /ipc|electron|login/iu.test(key)),
    })),
  ).toEqual({ require: 'undefined', ipc: [] })
})
