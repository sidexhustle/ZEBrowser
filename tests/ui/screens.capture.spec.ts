import { expect, test, type Page } from '@playwright/test'
import { VIEWPORTS } from './viewports'

/** Screenshots of the prototype for visual review. Run: npm run capture:screens (output: docs/screenshots/). */
const OUT = 'docs/screenshots'

async function open(page: Page, query: string) {
  await page.goto(`/?frame=1&${query}`)
  await page.evaluate(() => document.fonts.ready)
}
async function shot(page: Page, name: string) {
  await page.mouse.move(5, 700)
  await page.screenshot({ path: `${OUT}/${name}.png`, animations: 'disabled' })
}
const ready = (page: Page) => expect(page.getByTestId('web-content')).toHaveAttribute('data-state', 'ready')

for (const viewport of VIEWPORTS.filter((item) => ['1366x768', '1366x768-125pct', '1920x1080', '2560x1440-150pct'].includes(item.id))) {
  test.describe(viewport.label, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.scale })
    test(`main ${viewport.id} @capture`, async ({ page }) => {
      await open(page, 'sample=default')
      await ready(page)
      await shot(page, `main-${viewport.id}`)
      await open(page, 'sample=stress')
      await ready(page)
      await shot(page, `many-accounts-${viewport.id}`)
    })
  })
}

test.describe('screens 1366×768', () => {
  test.use({ viewport: { width: 1366, height: 720 } })

  test('first launch and dialogs @capture', async ({ page }) => {
    await open(page, '')
    await shot(page, 'first-launch')
    await page.getByRole('button', { name: 'Add your first account' }).click()
    await page.getByLabel('Account name').fill('Personal')
    await page.getByLabel('Home page').fill('linkedin.com')
    await shot(page, 'add-first-account')
    await open(page, 'sample=default')
    await page.locator('button[data-account-id="fo-technology"]').click({ button: 'right' })
    await shot(page, 'account-menu')
    await page.getByRole('menuitem', { name: 'Delete account…' }).click()
    await shot(page, 'delete-account')
  })

  test('states @capture', async ({ page }) => {
    await open(page, 'sample=default')
    await page.locator('button[data-account-id="so-community"]').click()
    await expect(page.getByTestId('state-waking')).toBeVisible()
    await shot(page, 'state-waking')
    await page.locator('button[data-account-id="fo-main"]').click()
    await ready(page)
    for (const state of ['Website unavailable', 'Page crash'] as const) {
      await page.getByRole('button', { name: 'More actions' }).click()
      await page.getByRole('menuitem', { name: state }).click()
      await shot(page, state === 'Page crash' ? 'state-crashed' : 'state-unavailable')
    }
    await page.getByTestId('address-field').getByRole('button').click()
    await page.getByRole('textbox', { name: 'Address' }).fill('forum dot example')
    await page.getByRole('textbox', { name: 'Address' }).press('Enter')
    await shot(page, 'state-invalid-address')
    for (let index = 0; index < 3; index += 1) await page.keyboard.press('Control+w')
    await expect(page.getByTestId('state-no-tabs')).toBeVisible()
    await shot(page, 'state-no-tabs')
  })

  test('narrow sidebar and light theme @capture', async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        'ze-browser:preferences',
        JSON.stringify({ state: { theme: 'light', sidebarWidths: { main: 64 } }, version: 1 }),
      ),
    )
    await open(page, 'sample=default')
    await ready(page)
    await shot(page, 'narrow-sidebar-light')
  })

  test('settings @capture', async ({ page }) => {
    await open(page, 'sample=default')
    await ready(page)
    const section = async (name: string, file: string) => {
      await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name }).click()
      await shot(page, file)
    }
    await page.keyboard.press('Control+,')
    await section('General', 'settings-general')
    await section('Account groups', 'settings-groups')
    await section('Performance', 'settings-performance')
    await section('Privacy and adblocking', 'settings-privacy')
    await section('Notifications', 'settings-notifications')
    await section('Keyboard shortcuts', 'settings-shortcuts')
    await section('About', 'settings-about')
    await section('Backup and restore', 'settings-backup')
    await page.getByRole('button', { name: 'Damaged' }).click()
    await shot(page, 'settings-backup-invalid')
    await page.getByRole('button', { name: 'Valid' }).click()
    await shot(page, 'settings-backup-preview')
    await page.getByRole('button', { name: 'Replace current configuration…' }).click()
    await shot(page, 'settings-backup-confirm')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await section('Manage accounts', 'settings-accounts')
    await page.getByRole('button', { name: 'Edit Business' }).click()
    await page.getByLabel('Account name').fill('Business — downtown store')
    await shot(page, 'settings-unsaved-changes')
    await section('Account groups', 'settings-discard-prompt')
  })
})
