// `npm run package [-- --smoke-test]`: builds the portable Windows app.
//   release/ZE Browser/                     portable folder (Start.bat, Update.bat, app/, README.txt)
//   release/ZE-Browser-<version>-portable-win-x64.zip
// Personal data is never part of the package: the app creates "data/" next to "app/" at first start.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { releaseFileNames } from '../src/core/domain/releases.ts'
import { verifyReleaseArtifacts, writeReleaseArtifacts } from './release-artifacts.mjs'
import { assertDesktopBundleHasNoMockCode } from './check-desktop-bundle.mjs'
import { assertPackageTarget } from './package-target.mjs'
import { writeThirdPartyNotices } from './third-party-notices.mjs'

const NAME = 'ZE Browser'
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const args = process.argv.slice(2)
const outputIndex = args.indexOf('--output-dir')
const output = resolve(outputIndex >= 0 ? args[outputIndex + 1] : 'release/verified')
const portable = join(output, NAME)
const names = releaseFileNames(version)
const run = (executable, arguments_) => {
  const result = spawnSync(executable, arguments_, { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Build step failed (${executable}, exit ${result.status}).`)
}
const npm = process.env.npm_execpath
if (!npm) throw new Error('Run packaging through npm run package.')

assertPackageTarget(output)
mkdirSync(output, { recursive: true })
const staging = mkdtempSync(join(tmpdir(), 'ze-package-'))
try {
  run(process.execPath, [npm, 'exec', '--offline', '--', 'electron-vite', 'build'])
  assertDesktopBundleHasNoMockCode()
  run(process.execPath, [
    npm,
    'exec',
    '--offline',
    '--',
    'electron-builder',
    '--win',
    'dir',
    '--x64',
    '--publish',
    'never',
    `--config.directories.output=${join(staging, 'builder')}`,
  ])

  const unpacked = join(staging, 'builder', 'win-unpacked')
  if (!existsSync(join(unpacked, `${NAME}.exe`))) throw new Error(`${NAME}.exe was not built`)
  const assembled = join(staging, NAME)
  mkdirSync(assembled)
  cpSync(unpacked, join(assembled, 'app'), { recursive: true })
  // Licences travel with the program files (app\ is replaced as a whole by updates).
  cpSync('LICENSE', join(assembled, 'app', 'LICENSE.txt'))
  const listed = writeThirdPartyNotices(join(assembled, 'app', 'THIRD-PARTY-NOTICES.txt'))
  console.log(`Third-party notices: ${listed} bundled packages`)
  cpSync(join('resources', 'portable'), assembled, { recursive: true })
  writeFileSync(join(assembled, 'VERSION.txt'), `${version}\n`)

  const zip = join(output, names.zip)
  const partial = `${zip}.partial`
  rmSync(partial, { force: true })
  run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    resolve('scripts/zip-portable.ps1'),
    '-Source',
    assembled,
    '-Destination',
    partial,
  ])
  renameSync(partial, zip)
  rmSync(portable, { recursive: true, force: true })
  cpSync(assembled, portable, { recursive: true })
  await writeReleaseArtifacts(output, version)
  await verifyReleaseArtifacts(output, version)
  const megabytes = (statSync(zip).size / 1024 / 1024).toFixed(1)

  if (args.includes('--smoke-test')) run(process.execPath, [resolve('scripts/smoke-portable.mjs'), zip])

  console.log(`\nPortable app:  ${resolve(portable)}`)
  console.log(`ZIP (${megabytes} MB): ${resolve(zip)}`)
  console.log('Start it with Start.bat in the portable folder.')
} finally {
  rmSync(staging, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
