import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { FuseState, FuseV1Options, getCurrentFuseWire } from '@electron/fuses'
import type { ReleaseManifest } from '@core/domain/releases'
import { ROOT } from './fixtures'
import { NEXT_VERSION } from './versions'

/** Real portable builds; production fuses remain unchanged in every test copy. */
export async function preparePortableFixtures() {
  const temp = mkdtempSync(join(tmpdir(), 'ze-portable-test-'))
  const output = join(temp, 'build')
  const result = spawnSync(process.execPath, [resolve(ROOT, 'scripts/package.mjs'), '--output-dir', output], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 180_000,
    env: process.env,
  })
  if (result.status !== 0) {
    rmSync(temp, { recursive: true, force: true })
    throw new Error(`Portable fixture build failed: ${result.stdout.slice(-6000)} ${result.stderr.slice(-6000)}`)
  }
  const base = join(output, 'ZE Browser')
  const wire = await getCurrentFuseWire(join(base, 'app', 'ZE Browser.exe'))
  if (
    wire[FuseV1Options.EnableNodeCliInspectArguments] !== FuseState.DISABLE ||
    wire[FuseV1Options.OnlyLoadAppFromAsar] !== FuseState.ENABLE ||
    wire[FuseV1Options.EnableEmbeddedAsarIntegrityValidation] === FuseState.ENABLE
  ) {
    throw new Error('Production portable binary must retain hardened fuses.')
  }
  const candidateParent = join(temp, 'candidate')
  const candidate = join(candidateParent, 'ZE Browser')
  const npm = process.env.npm_execpath
  if (!npm) throw new Error('Run portable fixtures through npm.')
  const build = spawnSync(
    process.execPath,
    [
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
      `--config.directories.output=${join(temp, 'candidate-builder')}`,
      `--config.extraMetadata.version=${NEXT_VERSION}`,
    ],
    { cwd: ROOT, encoding: 'utf8', timeout: 120_000 },
  )
  if (build.status !== 0) throw new Error(`Candidate fixture build failed: ${build.stdout.slice(-6000)} ${build.stderr}`)
  cpSync(join(temp, 'candidate-builder', 'win-unpacked'), join(candidate, 'app'), { recursive: true })
  cpSync(join(ROOT, 'resources', 'portable'), candidate, { recursive: true })
  writeFileSync(join(candidate, 'VERSION.txt'), `${NEXT_VERSION}\n`)
  const zip = join(temp, `ZE-Browser-${NEXT_VERSION}-portable-win-x64.zip`)
  const compressed = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      resolve(ROOT, 'scripts/zip-portable.ps1'),
      '-Source',
      candidate,
      '-Destination',
      zip,
    ],
    { encoding: 'utf8', timeout: 120_000 },
  )
  if (compressed.status !== 0) throw new Error(`Portable fixture ZIP failed: ${compressed.stderr}`)
  const bytes = readFileSync(zip)
  const manifest: ReleaseManifest = {
    format: 'ze-browser-release',
    formatVersion: 1,
    version: NEXT_VERSION,
    platform: 'win32',
    architecture: 'x64',
    asset: {
      name: `ZE-Browser-${NEXT_VERSION}-portable-win-x64.zip`,
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
    // The local release fixture is not published and has no real release commit.
    source: { commit: 'a'.repeat(40), dirty: false },
  }
  return { temp, base, zip, manifest }
}

export function copyPortable(base: string) {
  const temp = mkdtempSync(join(tmpdir(), 'ze-portable-copy-'))
  const root = join(temp, "Pr\u00fcf \u00d6rdner [test] & 100% ! '$", 'ZE Browser')
  cpSync(base, root, { recursive: true })
  return { temp, root, exe: join(root, 'app', 'ZE Browser.exe'), data: join(root, 'data') }
}

export function shortPortableExecutable(exe: string): string {
  const result = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      resolve(ROOT, 'tests/fixtures/portable-process.ps1'),
      '-Executable',
      exe,
      '-ShortPath',
    ],
    { encoding: 'utf8', timeout: 30_000 },
  )
  if (result.status !== 0 || !result.stdout.trim()) throw new Error(`Could not resolve the portable short path: ${result.stderr}`)
  return result.stdout.trim()
}

export function closePortable(exe: string): number[] {
  const result = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      resolve(ROOT, 'tests/fixtures/portable-process.ps1'),
      '-Executable',
      exe,
      '-Close',
    ],
    { encoding: 'utf8', timeout: 30_000 },
  )
  if (result.status !== 0) throw new Error(`Could not close the disposable portable app: ${result.stderr}`)
  const value: unknown = JSON.parse(result.stdout.trim())
  if (!Array.isArray(value) || !value.every((id) => typeof id === 'number')) throw new Error('Invalid portable process result.')
  return value
}

export function disposePortable(temp: string, exe: string): void {
  if (existsSync(exe)) closePortable(exe)
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
}
