import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { startReleaseServer } from '../test-site/release-server'
import type { ZeBridge } from '@core/ipc/contract'
import { closePortable, copyPortable, disposePortable, preparePortableFixtures, shortPortableExecutable } from './portable-fixture'
import { expect, ROOT, test } from './fixtures'
import { NativePortable } from './native-portable'
import { APP_VERSION, NEXT_VERSION } from './versions'

let fixtures: Awaited<ReturnType<typeof preparePortableFixtures>>
test.beforeAll(async () => {
  test.setTimeout(240_000)
  fixtures = await preparePortableFixtures()
})
test.afterAll(() => {
  if (fixtures) rmSync(fixtures.temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
})

test('a real portable update downloads, verifies, replaces only programs and restarts with accounts and logins', async ({ site }) => {
  test.setTimeout(180_000)
  const portable = copyPortable(fixtures.base)
  const server = await startReleaseServer(fixtures.manifest, fixtures.zip)
  const ze = new NativePortable(portable.exe, portable.data, site)
  try {
    const shortExe = shortPortableExecutable(portable.exe)
    expect(shortExe.toLowerCase()).not.toBe(portable.exe.toLowerCase())
    expect(realpathSync.native(shortExe)).toBe(realpathSync.native(portable.exe))
    await ze.launch({ ZE_UPDATE_TEST_SERVER: server.origin }, shortExe)
    await ze.addAccount('Account A', '/account?acct=A')
    await ze.signIn(await ze.page('acct=A'), 'Alice')
    await ze.addAccount('Account B', '/account?acct=B')
    await ze.signIn(await ze.page('acct=B'), 'Bob')
    await ze.selectAccount('Account A')
    mkdirSync(portable.data, { recursive: true })
    writeFileSync(join(portable.data, 'user-marker.txt'), 'keep this personal-data fixture')
    await ze.ui.keyboard.press('Control+,')
    await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'About', exact: true }).click()
    expect(server.calls).toHaveLength(0)
    await ze.ui.getByRole('button', { name: 'Check for updates' }).click()
    await expect(ze.ui.getByRole('button', { name: 'Download and restart' })).toBeEnabled()
    const preflight = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        resolve(ROOT, 'resources/portable/tools/update.ps1'),
        '-Root',
        realpathSync.native(portable.root),
        '-ZipPath',
        fixtures.zip,
        '-ValidateOnly',
        '-NonInteractive',
      ],
      { encoding: 'utf8', timeout: 30_000 },
    )
    expect(preflight.status, preflight.stdout + preflight.stderr).toBe(1)
    expect(preflight.stdout).toContain('Close other ZE Browser processes')
    const originalProcess = ze.process
    const requestStart = site.requests.length
    const prepared = ze.ui.evaluate(
      () =>
        new Promise<{ status: string; message?: string }>((done) => {
          const api = (window as typeof window & { ze: ZeBridge }).ze
          const stop = api.onState((state) => {
            if (state.updates.status === 'installing' || state.updates.status === 'error') {
              stop()
              done({ status: state.updates.status, ...(state.updates.status === 'error' ? { message: state.updates.message } : {}) })
            }
          })
        }),
    )
    await ze.ui.getByRole('button', { name: 'Download and restart' }).click()
    expect(await prepared).toEqual({ status: 'installing' })
    await expect.poll(() => originalProcess.exitCode, { timeout: 45_000 }).not.toBeNull()
    const log = join(portable.data, 'logs', 'main.log')
    await expect.poll(() => readFileSync(log, 'utf8').includes(`ZE Browser ${NEXT_VERSION} starting`), { timeout: 60_000 }).toBe(true)
    await expect
      .poll(() => site.requests.slice(requestStart).some((request) => request.path.includes('acct=A') && request.user === 'Alice'), {
        timeout: 30_000,
      })
      .toBe(true)
    expect(readFileSync(join(portable.data, 'user-marker.txt'), 'utf8')).toBe('keep this personal-data fixture')
    expect(readFileSync(join(portable.root, 'VERSION.txt'), 'utf8').trim()).toBe(NEXT_VERSION)
    expect(existsSync(join(portable.root, 'app.previous', 'ZE Browser.exe'))).toBe(true)
    expect(existsSync(join(portable.root, '.ze-update-journal'))).toBe(false)
    expect(server.calls.filter((call) => call.path.endsWith('/releases/latest'))).toHaveLength(1)
    expect(server.calls.every((call) => call.cookie === null)).toBe(true)
    closePortable(portable.exe)
    await ze.launch({ ZE_UPDATE_TEST_SERVER: server.origin })
    await expect(ze.accountRow('Account A')).toBeVisible()
    expect(await ze.identity(await ze.page('acct=A'))).toEqual(['Alice', 'Alice', 'Alice'])
    await ze.selectAccount('Account B')
    expect(await ze.identity(await ze.page('acct=B'))).toEqual(['Bob', 'Bob', 'Bob'])
    expect(
      await ze.ui.evaluate(() =>
        (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}).then((state) => state.app.version),
      ),
    ).toBe(NEXT_VERSION)
  } catch (error) {
    const files = [
      join(portable.data, 'updates', 'update.log'),
      join(portable.data, 'updates', 'launcher.log'),
      join(portable.data, 'updates', 'result.json'),
      join(portable.root, '.ze-update-journal'),
      join(portable.root, 'VERSION.txt'),
      join(portable.data, 'logs', 'main.log'),
    ]
    const diagnostic = files
      .filter((file) => existsSync(file))
      .map((file) => `${file}\n${readFileSync(file, 'utf8').slice(-6000)}`)
      .join('\n\n')
    await test.info().attach('portable-update-diagnostic', { body: diagnostic, contentType: 'text/plain' })
    console.log(diagnostic)
    throw error
  } finally {
    await ze.close()
    await server.close()
    disposePortable(portable.temp, portable.exe)
  }
})

test('a stalled or corrupted portable download is refused before replacing programs or closing the application', async ({ site }) => {
  const portable = copyPortable(fixtures.base)
  const server = await startReleaseServer(fixtures.manifest, fixtures.zip, 'stalled-download')
  const ze = new NativePortable(portable.exe, portable.data, site)
  try {
    await ze.launch({ ZE_UPDATE_TEST_SERVER: server.origin, ZE_UPDATE_TEST_IDLE_MS: '2000' })
    await ze.addAccount('Account A', '/account?acct=A')
    await ze.ui.keyboard.press('Control+,')
    await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'About', exact: true }).click()
    await ze.ui.getByRole('button', { name: 'Check for updates' }).click()
    await ze.ui.getByRole('button', { name: 'Download and restart' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText('no data arrived for 2 seconds')
    // A download that takes longer than the inactivity limit but keeps receiving data is not stopped.
    server.setScenario('bad-download')
    await ze.ui.getByRole('button', { name: 'Try again' }).click()
    await ze.ui.getByRole('button', { name: 'Download and restart' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText('checksum or size is incorrect')
    expect(ze.process.exitCode).toBeNull()
    expect(readFileSync(join(portable.root, 'VERSION.txt'), 'utf8').trim()).toBe(APP_VERSION)
    expect(existsSync(join(portable.root, 'app.previous'))).toBe(false)
    await ze.ui.keyboard.press('Escape')
    await expect(ze.accountRow('Account A')).toBeVisible()
  } finally {
    await ze.close()
    await server.close()
    disposePortable(portable.temp, portable.exe)
  }
})

test('the hardened portable preload routes website notifications to the main-process account', async ({ site }) => {
  const portable = copyPortable(fixtures.base)
  const ze = new NativePortable(portable.exe, portable.data, site)
  try {
    await ze.launch()
    await ze.addAccount('Account A', '/notify?acct=A')
    const page = await ze.page('/notify')
    await page.locator('#ask').click()
    await ze.ui.getByTestId('prompt-allow').click()
    await expect(page.locator('#result')).toHaveText('granted')
    await page.evaluate(() => {
      new Notification('Portable notification fixture', { body: 'Synthetic account notification' })
    })

    await expect
      .poll(() => {
        const db = new DatabaseSync(join(portable.data, 'application.db'), { readOnly: true })
        try {
          const row = db.prepare("SELECT value FROM meta WHERE key = 'notificationRoutes'").get()
          return typeof row?.value === 'string' ? row.value : ''
        } finally {
          db.close()
        }
      })
      .toContain('"accountId"')
    expect(await page.evaluate(() => ('ze' in window ? typeof window.ze : 'undefined'))).toBe('undefined')
  } finally {
    await ze.close()
    disposePortable(portable.temp, portable.exe)
  }
})

test('a portable app launched through a junction cannot replace programs', async ({ site }) => {
  const portable = copyPortable(fixtures.base)
  const linked = join(portable.temp, 'linked')
  symlinkSync(portable.root, linked, 'junction')
  const ze = new NativePortable(join(linked, 'app', 'ZE Browser.exe'), portable.data, site)
  try {
    await ze.launch()
    const state = await ze.ui.evaluate(() => (window as typeof window & { ze: ZeBridge }).ze.invoke('state:get', {}))
    expect(state.updates.canInstall).toBe(false)
    expect(existsSync(join(portable.root, 'app.previous'))).toBe(false)
  } finally {
    await ze.close()
    disposePortable(portable.temp, portable.exe)
  }
})

test('the portable app places its icon next to Start.bat and creates a desktop shortcut that starts this copy', async ({ site }) => {
  const portable = copyPortable(fixtures.base)
  const desktop = join(portable.temp, 'Desktop')
  mkdirSync(desktop)
  const ze = new NativePortable(portable.exe, portable.data, site)
  try {
    await ze.launch({ ZE_TEST_DESKTOP_DIR: desktop })
    const icon = join(portable.root, 'ZE Browser.ico')
    await expect.poll(() => existsSync(icon)).toBe(true)
    expect(readFileSync(icon).equals(readFileSync(resolve(ROOT, 'resources', 'icon.ico')))).toBe(true)

    await ze.ui.keyboard.press('Control+,')
    await ze.ui.getByTestId('create-shortcut').click()
    await expect(ze.ui.getByText('Shortcut “ZE Browser” is on your desktop', { exact: false })).toBeVisible()
    const link = join(desktop, 'ZE Browser.lnk')
    expect(existsSync(link)).toBe(true)
    // Windows keeps the shortcut's paths as UTF-16 text (Script Host would mangle the non-ASCII test folder).
    const shortcut = readFileSync(link)
    expect(shortcut.includes(Buffer.from(portable.exe, 'utf16le'))).toBe(true)
    expect(shortcut.includes(Buffer.from(dirname(portable.exe), 'utf16le'))).toBe(true)
    // Creating it again replaces it (e.g. after moving the folder).
    await ze.ui.getByTestId('create-shortcut').click()
    await expect(ze.ui.getByText('Shortcut “ZE Browser” is on your desktop', { exact: false }).first()).toBeVisible()
    expect(readdirSync(desktop)).toEqual(['ZE Browser.lnk'])
  } finally {
    await ze.close()
    disposePortable(portable.temp, portable.exe)
  }
})
