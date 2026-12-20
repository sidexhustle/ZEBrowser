import { expect, test } from './fixtures'

test('each account remembers website zoom through switching, sleeping, restart and reset', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.page('acct=A')
  await ze.pressInPage('acct=A', '=', ['control'])
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('110%')
  await ze.pressInPage('acct=A', '=', ['control'])
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('125%')

  await ze.addAccount('Account B', '/account?acct=B')
  await ze.page('acct=B')
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toBeHidden()
  await ze.pressInPage('acct=B', '=', ['control'])
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('110%')
  await ze.accountRow('Account A').click({ button: 'right' })
  await ze.ui.getByRole('menuitem', { name: 'Sleep now' }).click()
  await expect(ze.accountRow('Account A')).toContainText('Sleeping')
  await ze.selectAccount('Account A')
  await ze.page('acct=A')
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('125%')

  await ze.restart()
  await ze.page('acct=A')
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('125%')
  await ze.selectAccount('Account B')
  await ze.page('acct=B')
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('110%')
  await ze.pressInPage('acct=B', '0', ['control'])
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toBeHidden()
  await ze.restart()
  await ze.page('acct=B')
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toBeHidden()
})

test('visiting a different hostname does not carry or overwrite the first website zoom', async ({ ze, site }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  const page = await ze.page('acct=A')
  await ze.pressInPage('acct=A', '=', ['control'])
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('110%')

  const address = ze.ui.getByTestId('address-field')
  await address.getByRole('button', { name: /^Address:/u }).click()
  await address.getByRole('textbox', { name: 'Address' }).fill(site.url('/account?acct=A').replace('127.0.0.1', 'localhost'))
  await address.getByRole('textbox', { name: 'Address' }).press('Enter')
  await expect.poll(() => page.url()).toContain('localhost')
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toBeHidden()
  await address.getByRole('button', { name: /^Address:/u }).click()
  await address.getByRole('textbox', { name: 'Address' }).fill(site.url('/account?acct=A'))
  await address.getByRole('textbox', { name: 'Address' }).press('Enter')
  await expect.poll(() => page.url()).toContain('127.0.0.1')
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('110%')
})

test('Ctrl+wheel changes and remembers website zoom through the native input path', async ({ ze }) => {
  await ze.addAccount('Account A', '/account?acct=A')
  await ze.page('acct=A')
  await expect.poll(() => ze.visibleUrls()).toEqual([ze.site.url('/account?acct=A')])
  await ze.app.evaluate(async ({ BrowserWindow, webContents }) => {
    const window = BrowserWindow.getAllWindows()[0]
    window.show()
    window.focus()
    const contents = webContents.getAllWebContents().find((item) => item.getURL().includes('acct=A'))
    if (!contents) throw new Error('The account page was not found.')
    contents.focus()
    for (let waited = 0; !contents.isFocused() && waited < 2000; waited += 20) await new Promise((done) => setTimeout(done, 20))
    if (!contents.isFocused()) throw new Error('The page did not receive focus.')
    contents.sendInputEvent({ type: 'mouseMove', x: 100, y: 100 })
    // Chromium needs wheel ticks, not just pixel deltas, for Ctrl+wheel zoom.
    contents.sendInputEvent({
      type: 'mouseWheel',
      x: 100,
      y: 100,
      deltaX: 0,
      deltaY: 1,
      wheelTicksX: 0,
      wheelTicksY: 1,
      modifiers: ['control'],
    })
  })
  const zoom = ze.ui.getByRole('button', { name: /Reset zoom/u })
  // sendInputEvent also sends a phase-ended event with the same ticks: two native zoom requests.
  await expect(zoom).toHaveText('125%')
  await ze.restart()
  await ze.page('acct=A')
  await expect(ze.ui.getByRole('button', { name: /Reset zoom/u })).toHaveText('125%')
})
