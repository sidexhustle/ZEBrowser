import { createHash } from 'node:crypto'
import type { ReleaseManifest } from '@core/domain/releases'
import { startReleaseServer } from '../test-site/release-server'
import { expect, test } from './fixtures'
import { NEXT_VERSION } from './versions'

const zip = Buffer.from('Local metadata fixture; never installed.')
const manifest: ReleaseManifest = {
  format: 'ze-browser-release',
  formatVersion: 1,
  version: NEXT_VERSION,
  platform: 'win32',
  architecture: 'x64',
  asset: {
    name: `ZE-Browser-${NEXT_VERSION}-portable-win-x64.zip`,
    size: zip.length,
    sha256: createHash('sha256').update(zip).digest('hex'),
  },
  source: { commit: 'a'.repeat(40), dirty: false },
}

test('update checks are explicit, distinguish no stable release and rate limits, and can retry', async ({ ze }) => {
  const server = await startReleaseServer(manifest, zip, 'none')
  try {
    await ze.close()
    await ze.launch({ ZE_UPDATE_TEST_SERVER: server.origin })
    await ze.ui.keyboard.press('Control+,')
    await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'About', exact: true }).click()
    await expect(ze.ui.getByRole('button', { name: 'Check for updates' })).toBeVisible()
    expect(server.calls).toHaveLength(0)
    await ze.ui.getByRole('button', { name: 'Check for updates' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText('No stable release has been published')
    expect(server.calls).toHaveLength(1)
    server.setScenario('limited')
    await ze.ui.getByRole('button', { name: 'Check for updates' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText('GitHub is limiting')
    server.setScenario('available')
    await ze.ui.getByRole('button', { name: 'Try again' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText(`Version ${NEXT_VERSION} is available`)
    await expect(ze.ui.getByRole('button', { name: 'Download and restart' })).toBeDisabled()
    expect(server.calls.every((call) => call.cookie === null)).toBe(true)
  } finally {
    await server.close()
  }
})

test('invalid manifest checksums and foreign release assets fail without downloading or changing accounts', async ({ ze }) => {
  const server = await startReleaseServer(manifest, zip, 'bad-manifest')
  try {
    await ze.close()
    await ze.launch({ ZE_UPDATE_TEST_SERVER: server.origin })
    await ze.addAccount('Account A', '/account?acct=A')
    await ze.page('acct=A')
    await ze.ui.keyboard.press('Control+,')
    await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'About', exact: true }).click()
    await ze.ui.getByRole('button', { name: 'Check for updates' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText('manifest checksum')
    server.setScenario('foreign')
    await ze.ui.getByRole('button', { name: 'Try again' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText('trusted compatible Windows artifact')
    expect(server.calls.some((call) => call.path.endsWith('.zip'))).toBe(false)
    await ze.ui.keyboard.press('Escape')
    await expect(ze.accountRow('Account A')).toBeVisible()
  } finally {
    await server.close()
  }
})

test('a connection that fails before any response is retried once, still only after the click', async ({ ze }) => {
  const server = await startReleaseServer(manifest, zip, 'drop-first-connection')
  try {
    await ze.close()
    await ze.launch({ ZE_UPDATE_TEST_SERVER: server.origin })
    await ze.ui.keyboard.press('Control+,')
    await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'About', exact: true }).click()
    expect(server.calls).toHaveLength(0)
    await ze.ui.getByRole('button', { name: 'Check for updates' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText(`Version ${NEXT_VERSION} is available`)
    expect(server.calls.filter((call) => call.path.endsWith('/releases/latest'))).toHaveLength(2)
  } finally {
    await server.close()
  }
})

test('every redirect hop must stay on a trusted release address', async ({ ze }) => {
  const server = await startReleaseServer(manifest, zip, 'untrusted-redirect')
  try {
    await ze.close()
    await ze.launch({ ZE_UPDATE_TEST_SERVER: server.origin })
    await ze.ui.keyboard.press('Control+,')
    await ze.ui.getByTestId('settings-page').getByRole('button', { name: 'About', exact: true }).click()
    await ze.ui.getByRole('button', { name: 'Check for updates' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText('untrusted source')
    // The redirect target was refused before any request reached it.
    expect(server.calls.some((call) => call.path.startsWith('/cdn/'))).toBe(false)
    server.setScenario('available')
    await ze.ui.getByRole('button', { name: 'Try again' }).click()
    await expect(ze.ui.getByTestId('settings-page')).toContainText(`Version ${NEXT_VERSION} is available`)
    expect(server.calls.some((call) => call.path.startsWith('/cdn/'))).toBe(true)
  } finally {
    await server.close()
  }
})
