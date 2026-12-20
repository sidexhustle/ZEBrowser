// Smoke test of the packaged portable app, exactly as a user gets it: extracts the ZIP into a
// folder whose path contains spaces and non-ASCII characters, starts app\ZE Browser.exe without
// any test settings, and checks the data location, single-instance behaviour and clean exit.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const zip = resolve(process.argv[2] ?? '')
if (!existsSync(zip)) throw new Error(`ZIP not found: ${zip}`)
const temp = mkdtempSync(join(tmpdir(), 'ze-portable-'))
const target = join(temp, 'Prüf Ördner Café')
mkdirSync(target)
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const check = (condition, message) => {
  if (!condition) throw new Error(`Smoke test failed: ${message}`)
  console.log(`  ok  ${message}`)
}

async function waitFor(predicate, timeoutMs, what) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await sleep(250)
  }
  throw new Error(`Smoke test failed: timed out waiting for ${what}`)
}

const env = { ...process.env }
for (const key of ['ZE_DATA_DIR', 'ZE_TEST', 'ELECTRON_RENDERER_URL', 'ELECTRON_RUN_AS_NODE']) delete env[key]

let child
try {
  console.log(`Portable smoke test in ${target}`)
  // Windows tar.exe cannot handle non-ASCII paths: extract next to it, then move the folder.
  const staging = join(temp, 'staging')
  mkdirSync(staging)
  const extracted = spawnSync('tar.exe', ['-x', '-f', zip, '-C', staging], { stdio: 'inherit' })
  if (extracted.status !== 0) throw new Error('could not extract the ZIP')
  renameSync(join(staging, 'ZE Browser'), join(target, 'ZE Browser'))
  const root = join(target, 'ZE Browser')
  const exe = join(root, 'app', 'ZE Browser.exe')
  const log = join(root, 'data', 'logs', 'main.log')
  check(
    existsSync(exe) && existsSync(join(root, 'Start.bat')) && existsSync(join(root, 'Update.bat')),
    'package contains the app, Start.bat and Update.bat',
  )
  check(!existsSync(join(root, 'data')), 'package contains no personal data')
  check(
    readFileSync(join(root, 'app', 'LICENSE.txt'), 'utf8').includes('MIT License') &&
      ['react ', 'zod ', 'electron-log '].every((name) =>
        readFileSync(join(root, 'app', 'THIRD-PARTY-NOTICES.txt'), 'utf8').includes(name),
      ) &&
      existsSync(join(root, 'app', 'LICENSES.chromium.html')),
    'package contains the licence and third-party notices',
  )

  child = spawn(exe, [], { env, stdio: 'ignore' })
  await waitFor(() => existsSync(log) && readFileSync(log, 'utf8').includes('ui-ready'), 60_000, 'the window to open')
  check(readFileSync(log, 'utf8').includes('(portable data folder'), 'uses the portable data folder next to the app')
  check(
    existsSync(join(root, 'data', 'application.db')) && existsSync(join(root, 'data', 'browser')),
    'creates data/application.db and data/browser',
  )
  check(
    !readdirSync(join(root, 'app')).some((name) => ['data', 'application.db', 'Partitions'].includes(name)),
    'writes nothing into the app folder',
  )
  const icon = join(root, 'ZE Browser.ico')
  check(
    existsSync(icon) && readFileSync(icon).equals(readFileSync(join(root, 'app', 'resources', 'ZE Browser.ico'))),
    'places ZE Browser.ico next to Start.bat',
  )

  const second = spawnSync(exe, [], { env, timeout: 30_000 })
  check(second.status === 0, 'a second start hands over to the running app and exits')

  spawnSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${child.pid}).CloseMainWindow() | Out-Null`])
  await waitFor(() => child.exitCode !== null, 30_000, 'the app to close')
  check(readFileSync(log, 'utf8').includes('ZE Browser closed'), 'closes cleanly after saving')
  console.log('Portable smoke test passed.')
} finally {
  if (child && child.exitCode === null) child.kill()
  await sleep(1000)
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
