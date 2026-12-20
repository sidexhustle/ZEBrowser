// After publishing: a portable build of this source, labelled as an old version, finds the latest
// published GitHub release and installs it with Download and restart — through GitHub's real
// release API and download CDN, which the local fixture server can only imitate. Synthetic local
// accounts only; network: the local test site and GitHub.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { LATEST_RELEASE_API_URL } from '@core/domain/releases'
import { expect, ROOT, test } from '../e2e/fixtures'
import { NativePortable } from '../e2e/native-portable'
import { copyPortable, disposePortable } from '../e2e/portable-fixture'

const OLD_VERSION = '0.0.1'

test('an older portable build updates itself from the latest published GitHub release', async ({ site }) => {
  const latest = await fetch(LATEST_RELEASE_API_URL, { headers: { Accept: 'application/vnd.github+json' } })
  expect(latest.ok, `GitHub API: HTTP ${latest.status}`).toBe(true)
  const version = ((await latest.json()) as { tag_name: string }).tag_name.replace(/^v/u, '')

  const temp = mkdtempSync(join(tmpdir(), 'ze-live-update-'))
  const built = spawnSync(
    process.execPath,
    [
      process.env.npm_execpath!,
      'exec',
      '--offline',
      '--',
      'electron-builder',
      '--win',
      'dir',
      '--x64',
      '--publish',
      'never',
      `--config.directories.output=${join(temp, 'builder')}`,
      `--config.extraMetadata.version=${OLD_VERSION}`,
    ],
    { cwd: ROOT, encoding: 'utf8', timeout: 600_000 },
  )
  expect(built.status, built.stdout.slice(-2000) + built.stderr.slice(-2000)).toBe(0)
  const base = join(temp, 'base', 'ZE Browser')
  cpSync(join(temp, 'builder', 'win-unpacked'), join(base, 'app'), { recursive: true })
  cpSync(resolve(ROOT, 'resources', 'portable'), base, { recursive: true })
  writeFileSync(join(base, 'VERSION.txt'), `${OLD_VERSION}\n`)
  const portable = copyPortable(base)
  const ze = new NativePortable(portable.exe, portable.data, site)
  const log = join(portable.data, 'logs', 'main.log')
  try {
    await ze.launch()
    await ze.addAccount('Account A', '/account?acct=A')
    await ze.signIn(await ze.page('acct=A'), 'Alice')
    await ze.ui.keyboard.press('Control+,')
    await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'About', exact: true }).click()
    await ze.ui.getByRole('button', { name: 'Check for updates' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText(`Version ${version} is available`, { timeout: 60_000 })
    const original = ze.process
    await ze.ui.getByRole('button', { name: 'Download and restart' }).click()
    await expect.poll(() => original.exitCode, { timeout: 600_000 }).not.toBeNull()
    await expect.poll(() => readFileSync(log, 'utf8').includes(`ZE Browser ${version} starting`), { timeout: 120_000 }).toBe(true)
    expect(readFileSync(join(portable.root, 'VERSION.txt'), 'utf8').trim()).toBe(version)
    expect(existsSync(join(portable.root, 'app.previous', 'ZE Browser.exe'))).toBe(true)
  } catch (error) {
    if (existsSync(log)) {
      const lines = readFileSync(log, 'utf8').split('\n')
      console.log(
        lines
          .filter((line) => /update|warn|error/iu.test(line))
          .slice(-12)
          .join('\n'),
      )
    }
    throw error
  } finally {
    await ze.close().catch(() => {})
    disposePortable(portable.temp, portable.exe)
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  }
})
