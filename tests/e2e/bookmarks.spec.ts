import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readBookmarksFile, type FileItem } from '@core/domain/bookmark-html'
import type { BookmarkNode } from '@core/domain/bookmarks'
import type { CommandPayload, ZeBridge } from '@core/ipc/contract'
import { expect, test, type ZeApp } from './fixtures'

/** Native file dialogs cannot be clicked by tests: both answer with this file. */
async function useFile(ze: ZeApp, file: string): Promise<void> {
  await ze.app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: target })
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [target] })
  }, file)
}

/** The id and name of the group of the account being used. */
async function activeGroup(ze: ZeApp): Promise<{ id: string; name: string }> {
  return ze.ui.evaluate(async () => {
    const state = await (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {})
    const account = state.config!.accounts.find((item) => item.id === state.runtime.activeAccountId)!
    return state.config!.groups.find((group) => group.id === account.groupId)!
  })
}

/**
 * Adds bookmarks through the app's own interface command (faster than clicking for setup); items
 * on the bar get the group of the account being used unless they name one.
 */
async function addBookmarks(ze: ZeApp, items: CommandPayload<'bookmarks:add'>[]): Promise<void> {
  const group = await activeGroup(ze)
  await ze.ui.evaluate(
    async ({ list, groupId }) => {
      const bridge = (window as typeof window & { ze: ZeBridge }).ze
      for (const item of list) await bridge.invoke('bookmarks:add', { groupId: item.parentId === null ? groupId : undefined, ...item })
    },
    { list: items, groupId: group.id },
  )
}

async function bookmarks(ze: ZeApp): Promise<BookmarkNode[]> {
  const state = await ze.ui.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
  return state.bookmarks ?? []
}

function outline(items: readonly FileItem[]): unknown[] {
  return items.map((item) => (item.kind === 'folder' ? [item.title, outline(item.children)] : [item.title, item.url]))
}

test('bookmarks show for the accounts of their group: the star and Ctrl+D bookmark a page, a click opens it in the current account', async ({
  ze,
  site,
}) => {
  await ze.addAccount('Account A', '/account?acct=A')
  const pageA = await ze.page('/account?acct=A')
  const bar = ze.ui.getByTestId('bookmarks-bar')
  await expect(bar).toContainText('For quick access')
  const star = ze.ui.getByTestId('bookmark-star')
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await star.click()
  const panel = ze.ui.getByTestId('bookmark-panel')
  await expect(panel).toContainText('Bookmark added')
  await expect(panel.getByLabel('Name')).toHaveValue('Test account page')
  await panel.getByLabel('Name').fill('Account page')
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect(panel).toHaveCount(0)
  await expect(bar.getByRole('button', { name: 'Account page', exact: true })).toBeVisible()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  expect((await bookmarks(ze))[0]?.icon).toMatch(/^data:image\/png;base64,/u)

  // Ctrl+D on a bookmarked page edits its bookmark instead of adding another one.
  await ze.pressInPage('/account?acct=A', 'D', ['control'])
  await expect(panel).toContainText('Edit bookmark')
  await ze.ui.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  expect(await bookmarks(ze)).toHaveLength(1)

  // Ctrl+D while another page has focus bookmarks that page.
  await pageA.goto(site.url('/links?acct=A'))
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await ze.pressInPage('/links?acct=A', 'D', ['control'])
  await expect(panel).toContainText('Bookmark added')
  await panel.getByLabel('Name').fill('Links')
  await panel.getByLabel('Name').press('Enter')
  await expect(bar.getByRole('button', { name: 'Links', exact: true })).toBeVisible()

  // Another account of the same group sees the same bar; a click opens the bookmark in that account's tab.
  await ze.addAccount('Account B', '/account?acct=B')
  const pageB = await ze.page('/account?acct=B')
  await expect(bar.getByRole('button')).toHaveText(['Account page', 'Links'])
  await bar.getByRole('button', { name: 'Links', exact: true }).click()
  await expect.poll(() => pageB.url()).toBe(site.url('/links?acct=A'))
  expect(pageA.url()).toBe(site.url('/links?acct=A'))
  await expect(ze.tabs()).toHaveCount(1)

  // Ctrl+click and middle-click: new background tabs of the current account.
  await bar.getByRole('button', { name: 'Account page', exact: true }).click({ modifiers: ['Control'] })
  await expect(ze.tabs()).toHaveCount(2)
  await bar.getByRole('button', { name: 'Account page', exact: true }).click({ button: 'middle' })
  await expect(ze.tabs()).toHaveCount(3)
  await expect(ze.tabs().first()).toHaveAttribute('aria-selected', 'true')

  // An account of another group has its own bar: the star adds to that group only.
  const work = await ze.ui.evaluate(async () => (window as typeof window & { ze: ZeBridge }).ze.invoke('group:add', { name: 'Work' }))
  await ze.addAccount('Account W', '/account?acct=W')
  const accountW = (await ze.accountRow('Account W').getAttribute('data-account-id'))!
  await ze.ui.evaluate(
    async ({ accountId, groupId }) =>
      (window as typeof window & { ze: ZeBridge }).ze.invoke('account:update', { accountId, patch: { groupId } }),
    { accountId: accountW, groupId: work.groupId },
  )
  await ze.selectAccount('Account W')
  await ze.page('/account?acct=W')
  await expect(bar).toContainText('No bookmarks for the group “Work” yet')
  // The same page as in the other group's bar is not bookmarked here.
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await star.click()
  await expect(panel).toContainText('Bookmark added')
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect(bar.getByRole('button')).toHaveText(['Test account page'])
  await ze.selectAccount('Account B')
  await expect(bar.getByRole('button')).toHaveText(['Account page', 'Links'])

  await ze.restart()
  await expect(ze.ui.getByTestId('bookmarks-bar').getByRole('button')).toHaveText(['Account page', 'Links'])
})

test('nested folders open as menus; bookmarks are added, edited, moved and deleted on the bar and in Settings › Bookmarks', async ({
  ze,
  site,
}) => {
  await ze.addAccount('Account A', '/account?acct=A')
  const page = await ze.page('/account?acct=A')
  await ze.ui.keyboard.press('Control+Shift+O')
  const settings = ze.ui.getByTestId('settings-page')
  await expect(settings.getByRole('heading', { name: 'Bookmarks', exact: true })).toBeVisible()
  const dialog = ze.ui.getByTestId('bookmark-dialog')
  const chooseFolder = async (name: string) => {
    await dialog.getByLabel('Folder').click()
    await ze.ui.getByRole('option', { name, exact: true }).click()
  }

  const group = await activeGroup(ze)
  await settings.getByRole('button', { name: 'Add folder…' }).click()
  await dialog.getByLabel('Name').fill('News')
  await dialog.getByLabel('Show in group').click()
  await ze.ui.getByRole('option', { name: group.name, exact: true }).click()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await settings.getByRole('button', { name: 'Add folder…' }).click()
  await dialog.getByLabel('Name').fill('Daily')
  await chooseFolder('News')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await settings.getByRole('button', { name: 'Add bookmark…' }).click()
  await dialog.getByLabel('Name').fill('Paper')
  await dialog.getByLabel('Address').fill('not an address')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toContainText('This is not a web address')
  await dialog.getByLabel('Address').fill(site.url('/title?count=3'))
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)

  // Move "Paper" from the bar into News › Daily with the Edit dialog.
  const tree = settings.getByTestId('bookmark-tree')
  await tree.getByRole('button', { name: 'Edit Paper' }).click()
  await chooseFolder('Daily')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(tree.getByRole('treeitem', { name: 'Paper' })).toHaveCount(0)
  await tree.getByRole('button', { name: 'Open News' }).click()
  await tree.getByRole('button', { name: 'Open Daily' }).click()
  await expect(tree.getByRole('treeitem', { name: 'Paper' })).toBeVisible()

  // Order: move a bookmark up.
  await addBookmarks(ze, [
    { parentId: null, title: 'First', url: site.url('/account?acct=first') },
    { parentId: null, title: 'Second', url: site.url('/account?acct=second') },
  ])
  await tree.getByRole('button', { name: 'Move Second up' }).click()
  await ze.ui.keyboard.press('Escape')
  const bar = ze.ui.getByTestId('bookmarks-bar')
  await expect(bar.getByRole('button')).toHaveText(['News', 'Second', 'First'])

  // Folder menus with submenus open a bookmark in the current tab.
  await bar.getByRole('button', { name: 'News', exact: true }).click()
  await ze.ui.getByRole('menuitem', { name: 'Daily' }).hover()
  await ze.ui.getByRole('menuitem', { name: 'Paper' }).click()
  await expect.poll(() => page.url()).toBe(site.url('/title?count=3'))

  // Right-click: rename, then delete the folder with its contents after confirming.
  await bar.getByRole('button', { name: 'Second', exact: true }).click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Edit…' }).click()
  await dialog.getByLabel('Name').fill('Renamed')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(bar.getByRole('button', { name: 'Renamed', exact: true })).toBeVisible()
  await bar.getByRole('button', { name: 'News', exact: true }).click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(ze.ui.getByRole('alertdialog')).toContainText('2 bookmarks and folders')
  await ze.ui.getByTestId('confirm-delete-bookmark').click()
  await expect(bar.getByRole('button')).toHaveText(['Renamed', 'First'])
  expect(await bookmarks(ze)).toHaveLength(2)
})

test('bookmarks that do not fit are in the » menu; the bookmarks bar can be hidden and shown again', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.page('/account?acct=A')
  await addBookmarks(
    ze,
    Array.from({ length: 40 }, (_, index) => ({
      parentId: null,
      title: `Bookmark number ${index + 1}`,
      url: site.url(`/account?n=${index + 1}`),
    })),
  )
  const bar = ze.ui.getByTestId('bookmarks-bar')
  const more = ze.ui.getByTestId('bookmarks-more')
  await expect(more).toBeVisible()
  const shown = await bar.getByRole('button', { name: /^Bookmark number/u }).count()
  expect(shown).toBeGreaterThan(0)
  expect(shown).toBeLessThan(40)
  await more.click()
  await expect(ze.ui.getByRole('menuitem')).toHaveCount(40 - shown)
  await expect(ze.ui.getByRole('menuitem', { name: 'Bookmark number 40' })).toBeVisible()
  await ze.ui.keyboard.press('Escape')

  // Ctrl+Shift+B, also while a page has focus; the setting is remembered.
  await ze.pressInPage('acct=A', 'B', ['control', 'shift'])
  await expect(bar).toHaveCount(0)
  await ze.restart()
  await expect(ze.ui.getByTestId('bookmarks-bar')).toHaveCount(0)
  await ze.ui.keyboard.press('Control+,')
  await ze.ui.getByRole('button', { name: 'Bookmarks', exact: true }).click()
  await ze.ui.getByLabel('Show bookmarks bar').click()
  await ze.ui.keyboard.press('Escape')
  await expect(ze.ui.getByTestId('bookmarks-bar')).toBeVisible()
})

test('imports bookmark files of Chrome and Edge into a folder “Imported” without a group and exports a file in Chrome’s format', async ({
  ze,
  site,
}) => {
  await ze.addAccount('Account A', '/account?acct=A')
  const file = join(ze.dataDir, 'bookmarks_12_20_26.html')
  writeFileSync(
    file,
    [
      '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
      '<!-- This is an automatically generated file.',
      '     It will be read and overwritten.',
      '     DO NOT EDIT! -->',
      '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
      '<TITLE>Bookmarks</TITLE>',
      '<H1>Bookmarks</H1>',
      '<DL><p>',
      '    <DT><H3 ADD_DATE="1797600000" LAST_MODIFIED="1797600000" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>',
      '    <DL><p>',
      `        <DT><A HREF="${site.url('/account?acct=docs')}" ADD_DATE="1797600000">Docs &amp; notes</A>`,
      '        <DT><H3 ADD_DATE="1797600000" LAST_MODIFIED="1797600000">News</H3>',
      '        <DL><p>',
      `            <DT><A HREF="${site.url('/title?count=5')}" ADD_DATE="1797600000">Inbox</A>`,
      '            <DT><A HREF="javascript:alert(1)" ADD_DATE="1797600000">Bookmarklet</A>',
      '        </DL><p>',
      '    </DL><p>',
      `    <DT><A HREF="${site.url('/links')}" ADD_DATE="1797600000">Other bookmark</A>`,
      '</DL><p>',
      '',
    ].join('\r\n'),
  )
  await useFile(ze, file)
  await ze.ui.keyboard.press('Control+Shift+O')
  await ze.ui.getByTestId('import-bookmarks').click()
  await expect(ze.ui.getByRole('status')).toContainText(
    'Imported 3 bookmarks and 1 folder into the folder “Imported”. 1 entry that is not a web address was skipped.',
  )
  // Importing again: another new folder.
  await ze.ui.getByTestId('import-bookmarks').click()
  await expect(ze.ui.getByRole('status')).toContainText('into the folder “Imported (1)”')
  // Without a group they are only listed in Settings; given a group, they show on its bars.
  const tree = ze.ui.getByTestId('bookmark-tree')
  await expect(tree.getByTestId('bookmark-group-label')).toHaveText(['No group', 'No group'])
  await expect(ze.ui.getByTestId('no-group-note')).toContainText('2 items on the bookmarks bar have no group')
  await ze.ui.keyboard.press('Escape')
  const bar = ze.ui.getByTestId('bookmarks-bar')
  await expect(bar.getByRole('button')).toHaveCount(1)
  await expect(bar).toContainText('No bookmarks for')
  await ze.ui.keyboard.press('Control+Shift+O')
  await tree.getByRole('treeitem', { name: 'Imported (1)' }).click()
  await ze.ui.getByTestId('set-group').click()
  await ze.ui.getByRole('option', { name: (await activeGroup(ze)).name, exact: true }).click()
  await ze.ui.keyboard.press('Escape')
  await ze.ui.keyboard.press('Escape')
  await expect(bar.getByRole('button')).toHaveText(['Imported (1)'])
  await bar.getByRole('button', { name: 'Imported (1)', exact: true }).click()
  await ze.ui.getByRole('menuitem', { name: 'News' }).hover()
  await expect(ze.ui.getByRole('menuitem', { name: 'Inbox' })).toBeVisible()
  await ze.ui.keyboard.press('Escape')
  await ze.ui.keyboard.press('Escape')

  // Export: Chrome's format with everything in the bookmarks-bar folder; it reads back the same.
  const exported = join(ze.dataDir, 'exported.html')
  await useFile(ze, exported)
  await ze.ui.keyboard.press('Control+Shift+O')
  await ze.ui.getByTestId('export-bookmarks').click()
  await expect(ze.ui.getByRole('status')).toContainText('Exported 6 bookmarks to exported.html.')
  const text = readFileSync(exported, 'utf8')
  expect(text.startsWith('<!DOCTYPE NETSCAPE-Bookmark-file-1>\r\n')).toBe(true)
  expect(text).toContain('<DT><H3 ADD_DATE="')
  expect(text).toContain('PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>')
  expect(text).toContain('Docs &amp; notes</A>')
  const read = readBookmarksFile(text)
  expect(read.ok && outline(read.items)).toEqual([
    [
      'Bookmarks bar',
      [
        [
          'Imported',
          [
            ['Docs & notes', site.url('/account?acct=docs')],
            ['News', [['Inbox', site.url('/title?count=5')]]],
            ['Other bookmark', site.url('/links')],
          ],
        ],
        [
          'Imported (1)',
          [
            ['Docs & notes', site.url('/account?acct=docs')],
            ['News', [['Inbox', site.url('/title?count=5')]]],
            ['Other bookmark', site.url('/links')],
          ],
        ],
      ],
    ],
  ])
})

test('a tab window shows the bookmarks bar and opens a bookmark in its own page; Ctrl+D there goes to the page', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.page('/account?acct=A')
  await addBookmarks(ze, [{ parentId: null, title: 'Links', url: site.url('/links?acct=A') }])
  await ze.ui.getByRole('button', { name: 'New tab' }).click()
  await expect(ze.tabs()).toHaveCount(2)
  const tabWindow = await ze.moveTabToWindow(0)
  await expect(tabWindow.getByTestId('bookmark-star')).toHaveCount(0)
  await tabWindow.getByTestId('bookmarks-bar').getByRole('button', { name: 'Links', exact: true }).click()
  await expect
    .poll(async () => (await ze.viewWindows()).filter((view) => view.window === 'tab').map((view) => new URL(view.url).pathname))
    .toEqual(['/links'])
  expect((await ze.viewWindows()).filter((view) => view.window === 'main').map((view) => new URL(view.url).pathname)).not.toContain(
    '/links',
  )

  await ze.pressInPage('/links?acct=A', 'D', ['control'])
  await expect(ze.ui.getByTestId('bookmark-panel')).toHaveCount(0)
  expect(await bookmarks(ze)).toHaveLength(1)
})

test('Settings › Bookmarks: select several, drag them into a folder or between items, delete several at once', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.page('/account?acct=A')
  await addBookmarks(
    ze,
    ['One', 'Two', 'Three', 'Four'].map((title) => ({ parentId: null, title, url: site.url(`/account?acct=${title}`) })),
  )
  const group = await activeGroup(ze)
  await ze.ui.evaluate(
    async (groupId) =>
      (window as typeof window & { ze: ZeBridge }).ze.invoke('bookmarks:addFolder', {
        parentId: null,
        title: 'Friends',
        index: 0,
        groupId,
      }),
    group.id,
  )
  const bar = ze.ui.getByTestId('bookmarks-bar')
  await expect(bar.getByRole('button')).toHaveText(['Friends', 'One', 'Two', 'Three', 'Four'])

  await ze.ui.keyboard.press('Control+Shift+O')
  const tree = ze.ui.getByTestId('bookmark-tree')
  const row = (name: string) => tree.getByRole('treeitem', { name, exact: true })
  await row('One').click()
  await row('Three').click({ modifiers: ['Control'] })
  await expect(ze.ui.getByTestId('bookmark-selection')).toContainText('2 selected')
  await expect(row('One')).toHaveAttribute('aria-selected', 'true')
  await expect(row('Two')).toHaveAttribute('aria-selected', 'false')

  // Drag the selection onto the folder: both move inside, in their order.
  await row('Three').dragTo(row('Friends'))
  await tree.getByRole('button', { name: 'Open Friends' }).click()
  await expect(tree.getByRole('treeitem')).toHaveText([/Friends/u, /One/u, /Three/u, /Two/u, /Four/u])
  await expect(row('One')).toHaveAttribute('aria-level', '2')

  // Drag one item out, before the folder (upper edge of the row): it shows on the bar again.
  const box = (await row('Friends').boundingBox())!
  await row('Three').click()
  await expect(ze.ui.getByTestId('bookmark-selection')).toContainText('1 selected')
  await row('Three').dragTo(row('Friends'), { targetPosition: { x: box.width / 2, y: 2 } })
  await expect(tree.getByRole('treeitem')).toHaveText([/Three/u, /Friends/u, /One/u, /Two/u, /Four/u])
  await expect(row('Three')).toHaveAttribute('aria-level', '1')

  // Below an open folder (lower edge of its row): the item becomes the folder's first item.
  await row('Three').dragTo(row('Friends'), { targetPosition: { x: box.width / 2, y: box.height - 2 } })
  await expect(tree.getByRole('treeitem')).toHaveText([/Friends/u, /Three/u, /One/u, /Two/u, /Four/u])
  await expect(row('Three')).toHaveAttribute('aria-level', '2')

  // Shift+click selects a range; "Delete selected" deletes all of it after one confirmation.
  await row('Two').click()
  await row('Four').click({ modifiers: ['Shift'] })
  await expect(ze.ui.getByTestId('bookmark-selection')).toContainText('2 selected')
  await ze.ui.getByTestId('delete-selected').click()
  await expect(ze.ui.getByRole('alertdialog')).toContainText('Delete 2 selected items?')
  await ze.ui.getByTestId('confirm-delete-selected').click()
  await expect(tree.getByRole('treeitem')).toHaveText([/Friends/u, /Three/u, /One/u])

  // With a group filter, the arrows move past items of other groups that are not shown.
  const other = await ze.ui.evaluate(async () => (window as typeof window & { ze: ZeBridge }).ze.invoke('group:add', { name: 'Other' }))
  await ze.ui.evaluate(
    async ({ groupId, url }) =>
      (window as typeof window & { ze: ZeBridge }).ze.invoke('bookmarks:add', { parentId: null, title: 'Hidden', url, groupId }),
    { groupId: other.groupId, url: site.url('/account?acct=hidden') },
  )
  await addBookmarks(ze, [{ parentId: null, title: 'Last', url: site.url('/account?acct=last') }])
  await ze.ui.getByTestId('bookmark-filter').click()
  await ze.ui.getByRole('option', { name: group.name, exact: true }).click()
  await expect(tree.getByRole('treeitem', { level: 1 })).toHaveText([/Friends/u, /Last/u])
  await tree.getByRole('button', { name: 'Move Last up' }).click()
  await expect(tree.getByRole('treeitem', { level: 1 })).toHaveText([/Last/u, /Friends/u])
  await expect(tree.getByRole('button', { name: 'Move Last up' })).toBeDisabled()
  await ze.ui.keyboard.press('Escape')
  await expect(bar.getByRole('button')).toHaveText(['Last', 'Friends'])
})

test('Open all opens the bookmarks of a folder as tabs of the current account; tabs close to the left or right', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.page('/account?acct=A')
  const group = await activeGroup(ze)
  await ze.ui.evaluate(
    async ({ groupId, urls }) => {
      const api = (window as typeof window & { ze: ZeBridge }).ze
      const { bookmarkId } = await api.invoke('bookmarks:addFolder', { parentId: null, title: 'Friends', groupId })
      for (const [index, url] of urls.entries())
        await api.invoke('bookmarks:add', { parentId: bookmarkId, title: `Friend ${index + 1}`, url })
      const sub = await api.invoke('bookmarks:addFolder', { parentId: bookmarkId, title: 'Sub' })
      await api.invoke('bookmarks:add', { parentId: sub.bookmarkId, title: 'Not opened', url: urls[0].replace('acct=F1', 'acct=sub') })
    },
    { groupId: group.id, urls: [site.url('/account?acct=F1'), site.url('/links?acct=F2'), site.url('/title?count=3')] },
  )
  await ze.ui.getByTestId('bookmarks-bar').getByRole('button', { name: 'Friends', exact: true }).click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Open all (3)' }).click()
  await expect(ze.tabs()).toHaveCount(4)
  // The first opened bookmark is shown.
  await expect(ze.tabs().nth(1)).toHaveAttribute('aria-selected', 'true')
  await ze.page('/account?acct=F1')
  await ze.page('/links?acct=F2')
  expect((await ze.viewWindows()).some((view) => view.url.includes('acct=sub'))).toBe(false)

  // Close tabs to the right of the second tab, then to the left of it.
  await ze.tabs().nth(1).click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Close tabs to the right' }).click()
  await expect(ze.tabs()).toHaveCount(2)
  await ze.tabs().nth(1).click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Close tabs to the left' }).click()
  await expect(ze.tabs()).toHaveCount(1)
  await ze.tabs().first().click({ button: 'right' })
  await expect(ze.ui.getByRole('menuitem', { name: 'Close tabs to the left' })).toBeDisabled()
  await expect(ze.ui.getByRole('menuitem', { name: 'Close tabs to the right' })).toBeDisabled()
  await ze.ui.keyboard.press('Escape')
  // Each closed tab can be reopened.
  await ze.ui.keyboard.press('Control+Shift+T')
  await expect(ze.tabs()).toHaveCount(2)
})
