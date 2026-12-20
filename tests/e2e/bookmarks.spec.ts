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

/** Adds bookmarks through the app's own interface command (faster than clicking for setup). */
async function addBookmarks(ze: ZeApp, items: CommandPayload<'bookmarks:add'>[]): Promise<void> {
  await ze.ui.evaluate(async (list) => {
    const bridge = (window as typeof window & { ze: ZeBridge }).ze
    for (const item of list) await bridge.invoke('bookmarks:add', item)
  }, items)
}

async function bookmarks(ze: ZeApp): Promise<BookmarkNode[]> {
  const state = await ze.ui.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
  return state.bookmarks ?? []
}

function outline(items: readonly FileItem[]): unknown[] {
  return items.map((item) => (item.kind === 'folder' ? [item.title, outline(item.children)] : [item.title, item.url]))
}

test('bookmarks are shared by all accounts: the star and Ctrl+D bookmark a page, a click opens it in the current account', async ({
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

  // Another account sees the same bar; a click opens the bookmark in that account's tab.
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

  await settings.getByRole('button', { name: 'Add folder…' }).click()
  await dialog.getByLabel('Name').fill('News')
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

test('imports bookmark files of Chrome and Edge like Chrome and exports a file in Chrome’s format', async ({ ze, site }) => {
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
    'Imported 3 bookmarks and 1 folder onto the bookmarks bar and into the folder “Imported”. 1 entry that is not a web address was skipped.',
  )
  // Importing again into a bar that has bookmarks: everything goes into a new folder.
  await ze.ui.getByTestId('import-bookmarks').click()
  await expect(ze.ui.getByRole('status')).toContainText('into the folder “Imported (1)”')
  await ze.ui.keyboard.press('Escape')
  const bar = ze.ui.getByTestId('bookmarks-bar')
  await expect(bar.getByRole('button')).toHaveText(['Docs & notes', 'News', 'Imported', 'Imported (1)'])
  await bar.getByRole('button', { name: 'Imported (1)', exact: true }).click()
  await ze.ui.getByRole('menuitem', { name: 'Bookmarks bar' }).hover()
  await expect(ze.ui.getByRole('menuitem', { name: 'Docs & notes' })).toBeVisible()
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
        ['Docs & notes', site.url('/account?acct=docs')],
        ['News', [['Inbox', site.url('/title?count=5')]]],
        ['Imported', [['Other bookmark', site.url('/links')]]],
        [
          'Imported (1)',
          [
            [
              'Bookmarks bar',
              [
                ['Docs & notes', site.url('/account?acct=docs')],
                ['News', [['Inbox', site.url('/title?count=5')]]],
              ],
            ],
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
