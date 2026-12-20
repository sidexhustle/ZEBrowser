import type { BookmarkNode } from '@core/domain/bookmarks'
import type { ZeBridge } from '@core/ipc/contract'
import { expect, test, type ZeApp } from './fixtures'

/** A blue 16×16 PNG (synthetic), different from the test site's pictures. */
const BLUE_SQUARE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR42mOQq7jznxLMMGrAqAGjBgwXAwBS3HEfXnXoBQAAAABJRU5ErkJggg==',
  'base64',
)

async function bookmarks(ze: ZeApp): Promise<BookmarkNode[]> {
  const state = await ze.ui.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
  return state.bookmarks ?? []
}

test('an account picture from a link is downloaded without any login, checked, and kept only when saved', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  const page = await ze.page('/account?acct=A')
  await page.locator('#user').fill('Alice')
  await page.locator('#login').click()
  await expect.poll(() => site.requests.some((request) => request.user === 'Alice')).toBe(true)

  await ze.accountRow('Account A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Edit account…' }).click()
  const edit = ze.ui.getByRole('dialog')
  await edit.getByRole('button', { name: 'Image from link…' }).click()
  const field = edit.getByTestId('image-link-field')
  const tryLink = async (link: string, problem: string) => {
    await field.getByLabel('Image link').fill(link)
    await field.getByRole('button', { name: 'Use', exact: true }).click()
    await expect(field.getByRole('alert')).toContainText(problem)
  }
  await tryLink('http://192.168.1.20/picture.png', 'local network')
  await tryLink(site.url('/image-redirect?to=http://10.0.0.5/picture.png'), 'local network')
  await tryLink(site.url('/not-an-image.png'), 'PNG, JPEG, GIF, WebP or ICO')
  await tryLink(site.url('/huge-picture.png'), '4096 × 4096')

  // Downloaded but not saved: nothing changes.
  const start = site.requests.length
  await field.getByLabel('Image link').fill(site.url('/picture.png?probe=1'))
  await field.getByRole('button', { name: 'Use', exact: true }).click()
  await expect(field).toHaveCount(0)
  const download = site.requests.slice(start).find((request) => request.path.startsWith('/picture.png'))
  expect(download?.user).toBeNull()
  await edit.getByRole('button', { name: 'Cancel' }).click()
  await expect(ze.accountRow('Account A').locator('img')).toHaveCount(0)

  await ze.accountRow('Account A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Edit account…' }).click()
  await edit.getByRole('button', { name: 'Image from link…' }).click()
  await field.getByLabel('Image link').fill(site.url('/picture.png'))
  await field.getByLabel('Image link').press('Enter')
  await expect(field).toHaveCount(0)
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(ze.accountRow('Account A').locator('img').first()).toHaveAttribute('src', /^data:image\/webp;base64,/u)
})

test('bookmark icons: the website icon once the page is opened, or an image from a link or a file, or automatic again', async ({
  ze,
  site,
}) => {
  await ze.addAccount('Account A', '/links?acct=A')
  await ze.page('/links?acct=A')
  await ze.ui.evaluate(async (url) => {
    const api = (window as typeof window & { ze: ZeBridge }).ze
    const state = await api.invoke('state:get', {})
    // On the bar of the account's group.
    await api.invoke('bookmarks:add', { parentId: null, title: 'Account', url, groupId: state.config!.accounts[0].groupId })
  }, site.url('/account?acct=A'))
  // Checked on the bar the user sees (reading the state from the test would count as delivered to the UI).
  const icon = () => ze.ui.getByTestId('bookmarks-bar').getByRole('button', { name: 'Account', exact: true }).locator('img')
  await expect(ze.ui.getByTestId('bookmarks-bar').getByRole('button', { name: 'Account', exact: true })).toBeVisible()
  await expect(icon()).toHaveCount(0)

  // Opening the bookmarked page gives the bookmark its website icon (also kept after a restart).
  await ze.ui.getByTestId('bookmarks-bar').getByRole('button', { name: 'Account', exact: true }).click()
  await expect(icon()).toHaveAttribute('src', /^data:image\/png;base64,/u)
  const pageIcon = (await icon().getAttribute('src'))!
  await ze.restart()
  await expect(icon()).toHaveAttribute('src', pageIcon)

  const editIcon = async () => {
    await ze.ui.getByTestId('bookmarks-bar').getByRole('button', { name: 'Account', exact: true }).click({ button: 'right' })
    await ze.ui.getByRole('menuitem', { name: 'Edit…' }).click()
    return ze.ui.getByTestId('bookmark-dialog')
  }
  let dialog = await editIcon()
  await dialog.getByRole('button', { name: 'From link…' }).click()
  await dialog.getByLabel('Image link').fill(site.url('/picture.png'))
  await dialog.getByRole('button', { name: 'Use', exact: true }).click()
  await expect(dialog.getByTestId('image-link-field')).toHaveCount(0)
  await expect(dialog.getByTestId('bookmark-icon-preview').locator('img')).not.toHaveAttribute('src', pageIcon)
  const linkIcon = (await dialog.getByTestId('bookmark-icon-preview').locator('img').getAttribute('src'))!
  expect(linkIcon).not.toBe(pageIcon)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(icon()).toHaveAttribute('src', linkIcon)

  dialog = await editIcon()
  await dialog.getByLabel('Icon file').setInputFiles({ name: 'icon.png', mimeType: 'image/png', buffer: BLUE_SQUARE })
  await expect(dialog.getByTestId('bookmark-icon-preview').locator('img')).not.toHaveAttribute('src', linkIcon)
  const fileIcon = (await dialog.getByTestId('bookmark-icon-preview').locator('img').getAttribute('src'))!
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(icon()).toHaveAttribute('src', fileIcon)

  // Automatic: the website's icon again, as the page is open.
  dialog = await editIcon()
  await dialog.getByRole('button', { name: 'Automatic icon' }).click()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(icon()).toHaveAttribute('src', pageIcon)
  await ze.restart()
  expect((await bookmarks(ze))[0].icon).toBe(pageIcon)
})
