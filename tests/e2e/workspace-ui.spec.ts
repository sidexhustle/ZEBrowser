import { expect, test } from './fixtures'
import { PICTURE } from './pictures'

test('edit an account and move it to another group without losing its login', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.signIn(await ze.page('acct=A'), 'Alice')

  await ze.accountRow('Account A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Edit account…' }).click()
  const dialog = ze.ui.getByRole('dialog')
  await dialog.locator('#account-name').fill('Account A renamed')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(ze.accountRow('Account A renamed')).toBeVisible()
  await expect(ze.ui.getByTestId('active-account-chip')).toContainText('Account A renamed')

  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByRole('button', { name: 'Account groups' }).click()
  await ze.ui.getByRole('textbox', { name: 'New group name' }).fill('Work')
  await ze.ui
    .getByTestId('settings-page')
    .getByRole('button', { name: /Add group/u })
    .click()
  await ze.ui.keyboard.press('Escape')
  await ze.accountRow('Account A renamed').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Move to group' }).click()
  await ze.ui.getByRole('menuitem', { name: 'Work' }).click()
  await expect(ze.ui.getByRole('region', { name: 'Work' }).locator('[data-account-id]')).toHaveCount(1)

  await ze.restart()
  await expect(ze.ui.getByRole('region', { name: 'Work' })).toContainText('Account A renamed')
  expect(await ze.identity(await ze.page('acct=A'))).toEqual(['Alice', 'Alice', 'Alice'])
})

test('Ctrl+click opens a background tab in the same account', async ({ ze }) => {
  await ze.addAccount('Account A', '/links?acct=A')
  const links = await ze.page('/links')
  const box = await links.locator('#plain').boundingBox()
  expect(box).toBeTruthy()
  await ze.app.evaluate(
    ({ webContents }, { x, y }) => {
      const contents = webContents.getAllWebContents().find((item) => item.getURL().includes('/links'))!
      contents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1, modifiers: ['control'] })
      contents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1, modifiers: ['control'] })
    },
    { x: Math.round(box!.x + 5), y: Math.round(box!.y + box!.height / 2) },
  )
  await ze.page('from=ctrl')
  await expect(ze.tabs()).toHaveCount(2)
  // The page with the link stays in front.
  await expect(ze.tabs().first()).toHaveAttribute('aria-selected', 'true')
})

test('window size and position are restored after a restart', async ({ ze }) => {
  await ze.app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    window.unmaximize()
    window.setBounds({ x: 60, y: 50, width: 1111, height: 700 })
  })
  await ze.ui.waitForTimeout(300)
  const before = await ze.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getNormalBounds())
  expect(before).toMatchObject({ x: 60, y: 50 })
  // Two restarts: the window must neither move nor grow (frameless windows and display scaling).
  for (let restart = 0; restart < 2; restart += 1) {
    await ze.restart()
    const after = await ze.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getNormalBounds())
    expect(after).toEqual(before)
  }
})

test('a video can go full screen and back', async ({ ze }) => {
  await ze.addAccount('Account A', '/fullscreen?acct=A')
  const page = await ze.page('/fullscreen')
  await page.locator('#enter').click()
  await expect(page.locator('#state')).toHaveText('fullscreen')
  await expect.poll(() => ze.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())).toBe(true)
  const sizes = await ze.app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    const view = window.contentView.children.find((child) => child.getVisible())!
    return { view: view.getBounds(), content: window.getContentBounds() }
  })
  expect(sizes.view.width).toBe(sizes.content.width)
  expect(sizes.view.height).toBe(sizes.content.height)
  await page.evaluate(() => document.exitFullscreen())
  await expect(page.locator('#state')).toHaveText('normal')
  await expect.poll(() => ze.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())).toBe(false)
})

test('the tab and the account show when a page plays audio', async ({ ze }) => {
  await ze.addAccount('Account A', '/audio?acct=A')
  const page = await ze.page('/audio')
  await page.locator('#play').click()
  await expect(ze.ui.getByTestId('tab-strip').getByLabel('Playing audio')).toBeVisible()
  await ze.addAccount('Account B', '/account?acct=B')
  await expect(ze.accountRow('Account A')).toContainText('Playing audio')
})

test('a still picture of the page stays visible under menus; the full settings page needs none', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.identity(await ze.page('acct=A'))
  const visiblePages = () =>
    ze.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.filter((view) => view.getVisible()).length)
  expect(await visiblePages()).toBe(1)

  await ze.ui.getByRole('button', { name: 'More actions' }).click()
  const snapshot = ze.ui.getByTestId('page-snapshot')
  await expect(snapshot).toBeVisible()
  await expect(snapshot).toHaveAttribute('src', /^data:image\/jpeg;base64,/u)
  expect(await snapshot.evaluate((image: HTMLImageElement) => image.naturalWidth > 0 && image.naturalHeight > 0)).toBe(true)
  // The live page is hidden so it cannot cover the menu.
  await expect.poll(visiblePages).toBe(0)
  await expect(ze.ui.getByRole('menu')).toBeVisible()

  await ze.ui.keyboard.press('Escape')
  await expect(snapshot).toHaveCount(0)
  await expect.poll(visiblePages).toBe(1)

  await ze.ui.keyboard.press('Control+,')
  await expect(ze.ui.getByTestId('settings-page')).toBeVisible()
  await expect.poll(visiblePages).toBe(0)
  await expect(snapshot).toHaveCount(0)
})

test('an uploaded picture becomes the account avatar', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.accountRow('Account A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Edit account…' }).click()
  const dialog = ze.ui.getByRole('dialog')
  await dialog.locator('input[type="file"]').setInputFiles({ name: 'picture.png', mimeType: 'image/png', buffer: PICTURE })
  await expect(dialog.getByText('Uploaded image (stored only on this computer).')).toBeVisible()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(ze.accountRow('Account A').locator('img').first()).toHaveAttribute('src', /^data:image\/webp;base64,/u)
})
