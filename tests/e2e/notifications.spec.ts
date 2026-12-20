import type { Page } from '@playwright/test'
import { expect, test, type ZeApp } from './fixtures'

/** Exercise the real native object's handlers without depending on Windows banner suppression. */
async function captureNativeNotifications(ze: ZeApp): Promise<void> {
  await ze.app.evaluate(({ Notification }) => {
    const state = globalThis as typeof globalThis & { zeTestNotifications: Electron.Notification[] }
    state.zeTestNotifications = []
    Notification.prototype.show = function () {
      state.zeTestNotifications.push(this)
      this.emit('show')
    }
    Notification.prototype.close = function () {
      this.emit('close')
    }
  })
}

async function allowNotifications(ze: ZeApp, page: Page): Promise<void> {
  const answer = page.evaluate(() => Notification.requestPermission())
  await ze.ui.getByTestId('prompt-allow').click()
  expect(await answer).toBe('granted')
}

async function showNotification(ze: ZeApp, page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = window as typeof window & { zeNotificationClicked: number }
    state.zeNotificationClicked = 0
    const notification = new Notification('Inbox', { body: 'A new message', tag: 'inbox', data: { staysInPage: true } })
    notification.onclick = () => {
      state.zeNotificationClicked += 1
    }
  })
  await expect
    .poll(() =>
      ze.app.evaluate(() => {
        const state = globalThis as typeof globalThis & { zeTestNotifications: Electron.Notification[] }
        return state.zeTestNotifications[0]?.title
      }),
    )
    .toBe('Account A - Inbox')
}

async function clickNative(ze: ZeApp): Promise<void> {
  await ze.app.evaluate(() => {
    const state = globalThis as typeof globalThis & { zeTestNotifications: Electron.Notification[] }
    state.zeTestNotifications[0].emit('click')
  })
}

test('an account-labelled notification opens its account, tab and window and dispatches the website click', async ({ ze }) => {
  await captureNativeNotifications(ze)
  await ze.addAccount('Account A', '/account?acct=A')
  const pageA = await ze.page('acct=A')
  await allowNotifications(ze, pageA)
  await showNotification(ze, pageA)
  await ze.pressInPage('acct=A', 'T', ['control'])
  await expect(ze.tabs()).toHaveCount(2)
  await ze.addAccount('Account B', '/account?acct=B')
  await ze.page('acct=B')
  await ze.ui.keyboard.press('Control+,')
  await expect(ze.ui.getByTestId('settings-page')).toBeVisible()
  await ze.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize())
  await clickNative(ze)
  await expect(ze.accountRow('Account A')).toHaveAttribute('aria-current', 'page')
  await expect(ze.tabs().nth(0)).toHaveAttribute('aria-selected', 'true')
  await expect(ze.ui.getByTestId('settings-page')).toBeHidden()
  await expect.poll(() => ze.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized())).toBe(false)
  await expect.poll(() => pageA.evaluate(() => (window as typeof window & { zeNotificationClicked: number }).zeNotificationClicked)).toBe(1)
})

test('a notification wakes its sleeping account without changing the other login', async ({ ze }) => {
  await captureNativeNotifications(ze)
  await ze.addAccount('Account A', '/account?acct=A')
  const pageA = await ze.page('acct=A')
  await ze.signIn(pageA, 'Alice')
  await allowNotifications(ze, pageA)
  await showNotification(ze, pageA)
  await ze.addAccount('Account B', '/account?acct=B')
  const pageB = await ze.page('acct=B')
  await ze.signIn(pageB, 'Bob')
  await ze.accountRow('Account A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Sleep now' }).click()
  await expect(ze.accountRow('Account A')).toContainText('Sleeping')
  await clickNative(ze)
  await expect(ze.accountRow('Account A')).toHaveAttribute('aria-current', 'page')
  expect(await ze.identity(await ze.page('acct=A'))).toEqual(['Alice', 'Alice', 'Alice'])
  expect(await ze.identity(pageB)).toEqual(['Bob', 'Bob', 'Bob'])
})

test('a notification from a removed account cannot reopen it or select another account', async ({ ze }) => {
  await captureNativeNotifications(ze)
  await ze.addAccount('Account A', '/account?acct=A')
  const pageA = await ze.page('acct=A')
  await allowNotifications(ze, pageA)
  await showNotification(ze, pageA)
  await ze.addAccount('Account B', '/account?acct=B')
  await ze.page('acct=B')
  await ze.accountRow('Account A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Delete account…' }).click()
  await ze.ui.getByRole('alertdialog').getByRole('button', { name: 'Delete account' }).click()
  await expect(ze.accountRow('Account A')).toHaveCount(0)
  await clickNative(ze)
  await expect(ze.accountRow('Account B')).toHaveAttribute('aria-current', 'page')
  await expect(ze.accountRow('Account A')).toHaveCount(0)
})
