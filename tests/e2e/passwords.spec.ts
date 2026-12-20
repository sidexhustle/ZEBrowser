import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

async function signIn(page: Page, user: string, password: string): Promise<void> {
  await page.locator('#username').fill(user)
  await page.locator('#password').fill(password)
  await page.locator('#submit').click()
  await page.waitForURL(/\/account/u)
}

test('a password saved after signing in is filled with one click, only in the same account', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/signin?acct=A')
  const page = await ze.page('/signin?acct=A')
  await signIn(page, 'alice', 'correct horse A')
  const bar = ze.ui.getByTestId('prompt-bar')
  await expect(bar).toContainText('Save the password for alice')
  await bar.getByRole('button', { name: 'Save password' }).click()
  await expect(bar).toHaveCount(0)

  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'Passwords', exact: true }).click()
  const settings = ze.ui.getByTestId('settings-page')
  await expect(settings).toContainText('127.0.0.1 · alice')
  // Shown only on request, hidden again; copied to the clipboard (the user's clipboard is restored).
  await expect(settings.getByTestId('login-password')).toHaveCount(0)
  await settings.getByRole('button', { name: 'Show the password for alice' }).click()
  await expect(settings.getByTestId('login-password')).toHaveText('correct horse A')
  await settings.getByRole('button', { name: 'Hide the password for alice' }).click()
  await expect(settings.getByTestId('login-password')).toHaveCount(0)
  const clipboard = await ze.app.evaluate(({ clipboard }) => clipboard.readText())
  try {
    await settings.getByRole('button', { name: 'Copy the password for alice' }).click()
    await expect.poll(() => ze.app.evaluate(({ clipboard }) => clipboard.readText())).toBe('correct horse A')
  } finally {
    await ze.app.evaluate(({ clipboard }, text) => clipboard.writeText(text), clipboard)
  }
  await ze.ui.keyboard.press('Escape')

  // Back on the sign-in page, the key in the toolbar shows and fills it; the page notices it like typing.
  await page.goto(site.url('/signin?acct=A'))
  await ze.ui.getByTestId('login-button').click()
  await ze.ui.getByRole('button', { name: 'Show the password for alice' }).click()
  await expect(ze.ui.getByRole('menu').getByTestId('login-password')).toHaveText('correct horse A')
  await expect(page.locator('#password')).toHaveValue('')
  await ze.ui.getByRole('menuitem', { name: /Fill alice/u }).click()
  await expect(page.locator('#username')).toHaveValue('alice')
  await expect(page.locator('#password')).toHaveValue('correct horse A')
  await expect(page.locator('#typed')).toHaveText('alice/15')

  // Another account on the same website never gets it.
  await ze.addAccount('Account B', '/signin?acct=B')
  const pageB = await ze.page('/signin?acct=B')
  await ze.ui.getByTestId('login-button').click()
  await expect(ze.ui.getByRole('menuitem', { name: 'No saved password for this account' })).toBeVisible()
  await expect(ze.ui.getByTestId('login-fill')).toHaveCount(0)
  await ze.ui.keyboard.press('Escape')
  await expect(pageB.locator('#password')).toHaveValue('')
})

test('a changed password is offered as an update; Not now and the switch save nothing; saved passwords survive a restart', async ({
  ze,
  site,
}) => {
  await ze.addAccount('Account A', '/signin?acct=A')
  let page = await ze.page('/signin?acct=A')
  const bar = ze.ui.getByTestId('prompt-bar')
  await signIn(page, 'alice', 'first password 1')
  await bar.getByRole('button', { name: 'Save password' }).click()

  // The same password again: nothing to ask.
  await page.goto(site.url('/signin?acct=A'))
  await signIn(page, 'alice', 'first password 1')
  await page.waitForTimeout(700)
  await expect(bar).toHaveCount(0)

  await page.goto(site.url('/signin?acct=A'))
  await signIn(page, 'alice', 'second password 2')
  await expect(bar).toContainText('Update the saved password for alice')
  await bar.getByRole('button', { name: 'Not now' }).click()
  await expect(bar).toHaveCount(0)

  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'Passwords', exact: true }).click()
  await ze.ui.getByRole('switch', { name: 'Offer to save passwords' }).click()
  await ze.ui.keyboard.press('Escape')
  await page.goto(site.url('/signin?acct=A'))
  await signIn(page, 'bob', 'third password 3')
  await page.waitForTimeout(700)
  await expect(bar).toHaveCount(0)

  // Encrypted for this Windows user and stored: still there after a restart, unchanged.
  await ze.restart()
  page = await ze.page('acct=A')
  await page.goto(site.url('/signin?acct=A'))
  await ze.ui.getByTestId('login-button').click()
  await expect(ze.ui.getByTestId('login-fill')).toHaveCount(1)
  await ze.ui.getByRole('menuitem', { name: 'Fill alice' }).click()
  await expect(page.locator('#password')).toHaveValue('first password 1')

  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'Passwords', exact: true }).click()
  await ze.ui.getByTestId('login-delete').click()
  await expect(ze.ui.getByTestId('settings-page')).toContainText('No saved passwords')
})

test('a sign-in without a form is offered too, and the toolbar can save what is typed on the page', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/signin-script?acct=A')
  const page = await ze.page('/signin-script?acct=A')
  await page.locator('#username').fill('carol@example.com')
  await page.locator('#password').fill('script password 4')
  await page.locator('#submit').click()
  const bar = ze.ui.getByTestId('prompt-bar')
  await expect(bar).toContainText('Save the password for carol@example.com')
  await bar.getByRole('button', { name: 'Not now' }).click()

  // Explicitly from the toolbar, without signing in.
  await page.goto(site.url('/signin-script?acct=A'))
  await page.locator('#username').fill('dave@example.com')
  await page.locator('#password').fill('typed password 5')
  await ze.ui.getByTestId('login-button').click()
  await ze.ui.getByTestId('login-save').click()
  await expect(ze.ui.getByText('Password saved for dave@example.com.')).toBeVisible()
  await page.reload()
  await ze.ui.getByTestId('login-button').click()
  await ze.ui.getByRole('menuitem', { name: 'Fill dave@example.com' }).click()
  await expect(page.locator('#password')).toHaveValue('typed password 5')
})

test('a mistyped sign-in leaves no outdated update question, and Fill replaces another username in the field', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/signin?acct=A')
  const page = await ze.page('/signin?acct=A')
  const bar = ze.ui.getByTestId('prompt-bar')
  await signIn(page, 'alice', 'correct horse')
  await bar.getByRole('button', { name: 'Save password' }).click()
  await expect(bar).toHaveCount(0)

  await page.goto(site.url('/signin?acct=A'))
  await signIn(page, 'alice', 'correct hrose')
  await expect(bar).toContainText('Update the saved password for alice')
  // The right password next: the question about the typo must not stay (it could overwrite the right one).
  await page.goto(site.url('/signin?acct=A'))
  await signIn(page, 'alice', 'correct horse')
  await expect(bar).toHaveCount(0)

  await page.goto(site.url('/signin?acct=A'))
  await page.locator('#username').fill('bob')
  await ze.ui.getByTestId('login-button').click()
  await ze.ui.getByRole('menuitem', { name: 'Fill alice' }).click()
  await expect(page.locator('#username')).toHaveValue('alice')
  await expect(page.locator('#password')).toHaveValue('correct horse')
})
