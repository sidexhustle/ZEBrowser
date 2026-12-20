import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '../..')
const SCRIPT = resolve(ROOT, 'resources/portable/tools/update.ps1')
const powershell = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File']
type Entry = { name: string; content: string; attributes?: number }

function fixture() {
  const temp = mkdtempSync(join(tmpdir(), 'ze-updater-'))
  const root = join(temp, "Portable [test] & 100% ! '$")
  mkdirSync(join(root, 'app'), { recursive: true })
  mkdirSync(join(root, 'tools'))
  mkdirSync(join(root, 'data'))
  writeFileSync(join(root, 'app', 'ZE Browser.exe'), 'MZ old programs')
  writeFileSync(join(root, 'VERSION.txt'), '0.1.0')
  writeFileSync(join(root, 'README.txt'), 'old readme')
  writeFileSync(join(root, 'Start.bat'), 'old start')
  writeFileSync(join(root, 'Update.bat'), 'old update')
  writeFileSync(join(root, 'tools', 'update.ps1'), readFileSync(SCRIPT))
  writeFileSync(join(root, 'data', 'application.db'), 'synthetic configuration: keep')
  writeFileSync(join(root, 'data', 'session-marker'), 'synthetic login storage: keep')
  return { temp, root }
}

function archive(temp: string, extra: Entry[] = []) {
  const entries: Entry[] = [
    { name: 'ZE Browser/app/ZE Browser.exe', content: 'MZ new programs' },
    { name: 'ZE Browser/VERSION.txt', content: '0.2.0' },
    { name: 'ZE Browser/README.txt', content: 'new readme' },
    { name: 'ZE Browser/Start.bat', content: 'new start' },
    { name: 'ZE Browser/Update.bat', content: 'new update' },
    { name: 'ZE Browser/tools/update.ps1', content: readFileSync(SCRIPT, 'utf8') },
    ...extra,
  ]
  const file = join(temp, 'entries.json')
  const zip = join(temp, 'update.zip')
  writeFileSync(file, JSON.stringify(entries))
  const result = spawnSync(
    'powershell.exe',
    [...powershell, resolve(ROOT, 'tests/fixtures/update-archive.ps1'), '-Manifest', file, '-Archive', zip],
    { encoding: 'utf8' },
  )
  if (result.status !== 0) throw new Error(result.stderr)
  return zip
}

function run(root: string, args: string[] = []) {
  return spawnSync('powershell.exe', [...powershell, SCRIPT, '-Root', root, '-NonInteractive', ...args], {
    encoding: 'utf8',
    timeout: 20_000,
  })
}

function kept(root: string) {
  expect(readFileSync(join(root, 'data', 'application.db'), 'utf8')).toBe('synthetic configuration: keep')
  expect(readFileSync(join(root, 'data', 'session-marker'), 'utf8')).toBe('synthetic login storage: keep')
}

it('replaces only programs, keeps all data and retains the previous version', () => {
  const { temp, root } = fixture()
  try {
    const result = run(root, ['-ZipPath', archive(temp), '-ExpectedVersion', '0.2.0'])
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(readFileSync(join(root, 'app', 'ZE Browser.exe'), 'utf8')).toBe('MZ new programs')
    expect(readFileSync(join(root, 'app.previous', 'ZE Browser.exe'), 'utf8')).toBe('MZ old programs')
    expect(readFileSync(join(root, 'VERSION.txt'), 'utf8')).toBe('0.2.0')
    kept(root)
    expect(existsSync(join(root, '.ze-update-journal'))).toBe(false)
    const outcome: unknown = JSON.parse(readFileSync(join(root, 'data', 'updates', 'result.json'), 'utf8'))
    expect(outcome).toMatchObject({ status: 'updated' })
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

it('rejects path traversal, case-insensitive duplicates, links and embedded data before replacement', () => {
  const { temp, root } = fixture()
  try {
    const unsafe: Entry[] = [
      { name: 'ZE Browser/../../outside', content: 'bad' },
      { name: 'ze browser/app/ze browser.exe', content: 'duplicate' },
      { name: 'ZE Browser/app/link', content: '../../outside', attributes: 0xa000 << 16 },
      { name: 'ZE Browser/data/application.db', content: 'replace data' },
    ]
    for (const entry of unsafe) {
      const directory = join(temp, `case-${unsafe.indexOf(entry)}`)
      mkdirSync(directory)
      const result = run(root, ['-ZipPath', archive(directory, [entry])])
      expect(result.status, result.stdout + result.stderr).toBe(1)
      expect(readFileSync(join(root, 'app', 'ZE Browser.exe'), 'utf8')).toBe('MZ old programs')
      kept(root)
    }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

it('rejects a checksum mismatch and preserves the original application', () => {
  const { temp, root } = fixture()
  try {
    const result = run(root, ['-ZipPath', archive(temp), '-ExpectedSha256', '0'.repeat(64)])
    expect(result.status).toBe(1)
    expect(result.stdout).toContain('checksum')
    expect(readFileSync(join(root, 'app', 'ZE Browser.exe'), 'utf8')).toBe('MZ old programs')
    kept(root)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

it('resumes an interrupted swap using its journal without resetting personal data', () => {
  const { temp, root } = fixture()
  try {
    const backup = join(root, 'app', '.ze-portable-files')
    mkdirSync(backup)
    writeFileSync(join(backup, 'VERSION.txt'), '0.1.0')
    renameSync(join(root, 'app'), join(root, 'app.previous'))
    writeFileSync(
      join(root, '.ze-update-journal'),
      `${JSON.stringify({
        formatVersion: 1,
        phase: 'old-moved',
        stage: `.ze-update-${'0'.repeat(32)}`,
        version: '0.2.0',
        updaterPid: 1,
      })}\n{"interrupted"`,
    )
    const result = run(root, ['-RecoverOnly'])
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(readFileSync(join(root, 'app', 'ZE Browser.exe'), 'utf8')).toBe('MZ old programs')
    expect(existsSync(join(root, '.ze-update-journal'))).toBe(false)
    kept(root)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

it('rolls back a locked wrapper file and completes recovery after the lock is released', async () => {
  const { temp, root } = fixture()
  const ready = join(temp, 'ready')
  const locker = spawn(
    'powershell.exe',
    [...powershell, resolve(ROOT, 'tests/fixtures/update-lock.ps1'), '-File', join(root, 'README.txt'), '-Ready', ready],
    { stdio: 'ignore' },
  )
  try {
    for (let attempt = 0; attempt < 100 && !existsSync(ready); attempt += 1) await new Promise((done) => setTimeout(done, 20))
    expect(existsSync(ready)).toBe(true)
    const result = run(root, ['-ZipPath', archive(temp)])
    expect(result.status, result.stdout + result.stderr).toBe(1)
    expect(readFileSync(join(root, 'app', 'ZE Browser.exe'), 'utf8')).toBe('MZ old programs')
    locker.kill()
    await new Promise<void>((done) => locker.once('exit', () => done()))
    const recovery = run(root, ['-RecoverOnly'])
    expect(recovery.status, recovery.stdout + recovery.stderr).toBe(0)
    expect(readFileSync(join(root, 'README.txt'), 'utf8')).toBe('old readme')
    expect(existsSync(join(root, '.ze-update-journal'))).toBe(false)
    kept(root)
  } finally {
    if (locker.exitCode === null) locker.kill()
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}, 60_000)

it('waits for a transient program-file lock before replacing programs', async () => {
  const { temp, root } = fixture()
  const ready = join(temp, 'ready')
  const locker = spawn(
    'powershell.exe',
    [...powershell, resolve(ROOT, 'tests/fixtures/update-lock.ps1'), '-File', join(root, 'app', 'ZE Browser.exe'), '-Ready', ready],
    { stdio: 'ignore' },
  )
  let updater: ReturnType<typeof spawn> | undefined
  try {
    for (let attempt = 0; attempt < 100 && !existsSync(ready); attempt++) await new Promise((done) => setTimeout(done, 20))
    expect(existsSync(ready)).toBe(true)
    const worker = spawn('powershell.exe', [...powershell, SCRIPT, '-Root', root, '-ZipPath', archive(temp), '-NonInteractive'])
    updater = worker
    let output = ''
    worker.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    worker.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    const exited = new Promise<number | null>((done, reject) => {
      worker.once('exit', done)
      worker.once('error', reject)
    })
    for (let attempt = 0; attempt < 100 && !output.includes('Waiting for Windows') && updater.exitCode === null; attempt++)
      await new Promise((done) => setTimeout(done, 20))
    expect(output).toContain('Waiting for Windows')
    const unlocked = new Promise<void>((done) => locker.once('exit', () => done()))
    locker.kill()
    await unlocked
    expect(await exited, output).toBe(0)
    expect(readFileSync(join(root, 'app', 'ZE Browser.exe'), 'utf8')).toBe('MZ new programs')
    expect(readFileSync(join(root, 'app.previous', 'ZE Browser.exe'), 'utf8')).toBe('MZ old programs')
    kept(root)
  } finally {
    if (updater?.exitCode === null && updater.signalCode === null) {
      const worker = updater
      const stopped = new Promise<void>((done) => worker.once('exit', () => done()))
      worker.kill()
      await stopped
    }
    if (locker.exitCode === null && locker.signalCode === null) {
      const stopped = new Promise<void>((done) => locker.once('exit', () => done()))
      locker.kill()
      await stopped
    }
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}, 30_000)

it('preserves the original application and reports a persistent program-file lock', async () => {
  const { temp, root } = fixture()
  const ready = join(temp, 'ready')
  const locker = spawn(
    'powershell.exe',
    [...powershell, resolve(ROOT, 'tests/fixtures/update-lock.ps1'), '-File', join(root, 'app', 'ZE Browser.exe'), '-Ready', ready],
    { stdio: 'ignore' },
  )
  try {
    for (let attempt = 0; attempt < 100 && !existsSync(ready); attempt++) await new Promise((done) => setTimeout(done, 20))
    expect(existsSync(ready)).toBe(true)
    const result = run(root, ['-ZipPath', archive(temp)])
    expect(result.status, result.stdout + result.stderr).toBe(1)
    expect(result.stdout).toContain('program files are still locked')
    expect(readFileSync(join(root, 'app', 'ZE Browser.exe'), 'utf8')).toBe('MZ old programs')
    expect(readFileSync(join(root, 'VERSION.txt'), 'utf8')).toBe('0.1.0')
    expect(existsSync(join(root, 'app.previous'))).toBe(false)
    expect(existsSync(join(root, '.ze-update-journal'))).toBe(false)
    expect(readdirSync(root).some((file) => file.startsWith('.ze-update-'))).toBe(false)
    const outcome: unknown = JSON.parse(readFileSync(join(root, 'data', 'updates', 'result.json'), 'utf8'))
    expect(outcome).toMatchObject({ status: 'failed' })
    kept(root)
  } finally {
    if (locker.exitCode === null && locker.signalCode === null) {
      const stopped = new Promise<void>((done) => locker.once('exit', () => done()))
      locker.kill()
      await stopped
    }
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}, 30_000)

it('accepts the ZE Browser icon next to Start.bat and keeps it with the other wrapper files', () => {
  const { temp, root } = fixture()
  try {
    const result = run(root, ['-ZipPath', archive(temp, [{ name: 'ZE Browser/ZE Browser.ico', content: 'synthetic icon' }])])
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(readFileSync(join(root, 'ZE Browser.ico'), 'utf8')).toBe('synthetic icon')
    expect(readFileSync(join(root, 'Start.bat'), 'utf8')).toBe('new start')
    kept(root)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
