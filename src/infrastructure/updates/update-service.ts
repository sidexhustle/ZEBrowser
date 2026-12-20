import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  accessSync,
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, parse, resolve } from 'node:path'
import { z } from 'zod'
import {
  assertPublicationReady,
  compareVersions,
  parsePublishedRelease,
  RELEASE_REPOSITORY,
  ReleaseValidationError,
  validateReleaseManifest,
  type PublishedRelease,
} from '@core/domain/releases'
import type { UpdateOutcome, UpdateState } from '@core/ipc/updates'
import type { DataPaths } from '../platform/data-paths'
import type { Logger } from '../platform/logger'
import { type GitHubUpdateSource, LATEST_RELEASE_URL, UpdateError } from './github-source'

const outcomeSchema = z
  .object({
    formatVersion: z.literal(1),
    status: z.enum(['updated', 'failed']),
    version: z.string().max(128),
    message: z.string().max(2000),
  })
  .strict()
const handoffSchema = z.object({
  formatVersion: z.literal(1),
  updaterPid: z.number().int().positive(),
  phase: z.literal('prepared'),
  version: z.string(),
  stage: z.string().regex(/^\.ze-update-[a-f0-9]{32}$/u),
})

/** A download fails only when no data arrives for this long, so slow but steady connections finish. */
const DOWNLOAD_IDLE_MS = 60_000

/** Starts no update work until a trusted UI command is received. */
export class UpdateService {
  private current: UpdateState
  private candidate: PublishedRelease | null = null
  private checking: Promise<void> | null = null
  private readonly root: string
  private readonly runner: string

  constructor(
    private readonly deps: {
      version: string
      isPackaged: boolean
      paths: DataPaths
      source: GitHubUpdateSource
      log: Logger
      onChange: () => void
      isBusy: () => boolean
      quit: () => void
      /** Tests only: a shorter download inactivity limit. */
      downloadIdleMs?: number
    },
  ) {
    this.root = dirname(deps.paths.root)
    this.runner = join(this.root, 'tools', 'update.ps1')
    this.current = { status: 'idle', canInstall: this.canInstall() }
  }

  state(): UpdateState {
    return this.current
  }

  check(): Promise<void> {
    if (this.checking) return this.checking
    if (this.current.status === 'downloading' || this.current.status === 'installing')
      return Promise.reject(new UpdateError('An update is already in progress.'))
    this.checking = this.checkNow().finally(() => {
      this.checking = null
    })
    return this.checking
  }

  releasePage(): string {
    return this.candidate?.notesUrl ?? `https://github.com/${RELEASE_REPOSITORY}/releases`
  }

  consumeOutcome(): UpdateOutcome | null {
    const file = join(this.deps.paths.root, 'updates', 'result.json')
    if (!existsSync(file)) return null
    try {
      if (statSync(file).size > 16 * 1024) throw new UpdateError('The updater result is too large.')
      const value: unknown = JSON.parse(readFileSync(file, 'utf8'))
      const parsed = outcomeSchema.safeParse(value)
      if (!parsed.success) throw new UpdateError('The updater result is invalid.')
      if (parsed.data.status === 'updated' && parsed.data.version !== this.deps.version) {
        return {
          ...parsed.data,
          status: 'failed',
          message: `The update expected ${parsed.data.version}, but ${this.deps.version} started. Your personal data was kept.`,
        }
      }
      return parsed.data
    } catch (error) {
      this.deps.log.warn(`Could not read updater result (${error instanceof Error ? error.name : 'unknown error'})`)
      return {
        formatVersion: 1,
        status: 'failed',
        version: '',
        message: 'The updater result could not be read. Check the version in About and data/updates/update.log.',
      }
    } finally {
      rmSync(file, { force: true })
    }
  }

  async install(): Promise<void> {
    const release = this.candidate
    if (!release || this.current.status !== 'available') throw new UpdateError('Check for an available update first.')
    if (!this.canInstall()) throw new UpdateError('Use the portable Windows build to install updates.')
    if (this.deps.isBusy()) throw new UpdateError('Finish calls and downloads, or close their tabs, before updating.')
    const work = mkdtempSync(join(tmpdir(), 'ze-update-'))
    let launched = false
    let marked = false
    try {
      this.set({
        status: 'downloading',
        canInstall: true,
        version: release.version,
        notesUrl: release.notesUrl,
        totalBytes: release.zip.size,
        receivedBytes: 0,
      })
      const zip = join(work, release.zip.name)
      await this.download(release, zip)
      if (this.deps.isBusy()) throw new UpdateError('A call or download started. Finish it before restarting to update.')
      const runner = join(work, 'update.ps1')
      copyFileSync(this.runner, runner)
      const common = [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        runner,
        '-Root',
        this.root,
        '-ZipPath',
        zip,
        '-ExpectedSha256',
        release.zip.sha256,
        '-ExpectedVersion',
        release.version,
        '-WaitPid',
        String(process.pid),
        '-NonInteractive',
      ]
      await this.runPowerShell([...common, '-ValidateOnly'])
      writeFileSync(join(this.root, '.ze-update-lock'), '', { flag: 'wx' })
      marked = true
      mkdirSync(join(this.deps.paths.root, 'updates'), { recursive: true })
      const job = join(work, 'job.json')
      writeFileSync(
        job,
        JSON.stringify({
          formatVersion: 1,
          root: this.root,
          zip,
          sha256: release.zip.sha256,
          version: release.version,
          parentPid: process.pid,
        }),
      )
      const output = await this.runPowerShell([
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        runner,
        '-LaunchWorker',
        '-JobFile',
        job,
      ])
      writeFileSync(join(this.deps.paths.root, 'updates', 'launcher.log'), output)
      const worker = z.object({ pid: z.number().int().positive() }).parse(JSON.parse(output))
      launched = true
      // Process creation is not readiness: wait until the worker has validated and owns the handoff.
      try {
        await this.waitForUpdater(worker.pid, release.version)
      } catch (error) {
        writeFileSync(join(work, 'cancel'), '1')
        throw error
      }
      this.set({
        status: 'installing',
        canInstall: true,
        version: release.version,
        notesUrl: release.notesUrl,
        totalBytes: release.zip.size,
        receivedBytes: release.zip.size,
      })
      setTimeout(this.deps.quit, 100)
    } catch (error) {
      const message = this.message(error, 'The update could not be prepared. Your application and data were not replaced.')
      this.deps.log.warn(
        `Preparing update failed (${error instanceof Error ? error.name : 'unknown error'})`,
        error instanceof Error ? error.message : 'Unknown error',
      )
      this.set({ status: 'error', canInstall: this.canInstall(), message })
      throw new UpdateError(message)
    } finally {
      if (!launched) {
        if (marked) rmSync(join(this.root, '.ze-update-lock'), { force: true })
        rmSync(work, { recursive: true, force: true })
      }
    }
  }

  private async checkNow(): Promise<void> {
    this.candidate = null
    this.set({ status: 'checking', canInstall: this.canInstall() })
    try {
      const response = await this.deps.source.request(LATEST_RELEASE_URL, AbortSignal.timeout(20_000))
      if (response.status === 404) {
        await response.body?.cancel()
        this.set({ status: 'no-release', canInstall: this.canInstall() })
        return
      }
      this.requireOk(response)
      const release = parsePublishedRelease(await this.readJson(response, 1024 * 1024))
      if (compareVersions(release.version, this.deps.version) <= 0) {
        this.set({ status: 'current', canInstall: this.canInstall(), latestVersion: release.version })
        return
      }
      const manifestResponse = await this.deps.source.request(release.manifest.url, AbortSignal.timeout(20_000))
      this.requireOk(manifestResponse)
      const bytes = await this.readBytes(manifestResponse, 16 * 1024)
      if (bytes.byteLength !== release.manifest.size || createHash('sha256').update(bytes).digest('hex') !== release.manifest.sha256) {
        throw new UpdateError('The release manifest checksum or size is incorrect.')
      }
      const value = this.parseJson(bytes)
      assertPublicationReady(validateReleaseManifest(value, release))
      this.candidate = release
      this.set({
        status: 'available',
        canInstall: this.canInstall(),
        version: release.version,
        notesUrl: release.notesUrl,
        totalBytes: release.zip.size,
        receivedBytes: 0,
      })
    } catch (error) {
      // Messages name only the fixed GitHub endpoints, never personal data.
      this.deps.log.warn(`Manual update check failed (${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error'})`)
      this.set({
        status: 'error',
        canInstall: this.canInstall(),
        message: this.message(error, 'Could not check GitHub Releases. Check your connection and try again.'),
      })
    }
  }

  private async download(release: PublishedRelease, target: string): Promise<void> {
    const idleMs = this.deps.downloadIdleMs ?? DOWNLOAD_IDLE_MS
    const controller = new AbortController()
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
    let stalled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    // Restarted by every chunk: a stalled connection is stopped, a slow one is not.
    const watch = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        stalled = true
        controller.abort()
        void reader?.cancel().catch(() => {})
      }, idleMs)
    }
    const stall = () =>
      new UpdateError(
        `The download stopped: no data arrived for ${Math.round(idleMs / 1000)} seconds. Check your connection and try again, or download the ZIP from the release page and drag it onto Update.bat.`,
      )
    watch()
    try {
      const response = await this.deps.source.request(release.zip.url, controller.signal)
      this.requireOk(response)
      if (!response.body) throw new UpdateError('The update download was empty.')
      const file = await open(target, 'wx')
      reader = response.body.getReader()
      const hash = createHash('sha256')
      let total = 0,
        lastPush = 0
      try {
        for (;;) {
          const next = await reader.read()
          if (next.done) break
          watch()
          total += next.value.byteLength
          if (total > release.zip.size) throw new UpdateError('The update download is larger than the verified release.')
          hash.update(next.value)
          await file.writeFile(next.value)
          if (Date.now() - lastPush > 100) {
            lastPush = Date.now()
            this.set({
              status: 'downloading',
              canInstall: true,
              version: release.version,
              notesUrl: release.notesUrl,
              totalBytes: release.zip.size,
              receivedBytes: total,
            })
          }
        }
        if (stalled) throw stall()
        await file.sync()
      } finally {
        await file.close()
        await reader.cancel().catch(() => {})
      }
      if (total !== release.zip.size || hash.digest('hex') !== release.zip.sha256) {
        throw new UpdateError('The update download checksum or size is incorrect. No program files were replaced.')
      }
    } catch (error) {
      throw stalled ? stall() : error
    } finally {
      clearTimeout(timer)
    }
  }

  private async readJson(response: Response, limit: number): Promise<unknown> {
    return this.parseJson(await this.readBytes(response, limit))
  }

  private parseJson(bytes: Uint8Array): unknown {
    try {
      return JSON.parse(new TextDecoder().decode(bytes)) as unknown
    } catch {
      throw new UpdateError('GitHub returned invalid release JSON.')
    }
  }

  private async readBytes(response: Response, limit: number): Promise<Uint8Array> {
    if (!response.body) throw new UpdateError('GitHub returned an empty response.')
    const reader = response.body.getReader()
    const parts: Uint8Array[] = []
    let size = 0
    try {
      for (;;) {
        const next = await reader.read()
        if (next.done) break
        size += next.value.byteLength
        if (size > limit) throw new UpdateError('GitHub returned too much release information.')
        parts.push(next.value)
      }
    } finally {
      await reader.cancel()
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const part of parts) {
      bytes.set(part, offset)
      offset += part.byteLength
    }
    return bytes
  }

  private requireOk(response: Response): void {
    if (response.status === 403 || response.status === 429)
      throw new UpdateError('GitHub is limiting or blocking update checks. Try again later.')
    if (!response.ok) throw new UpdateError(`GitHub could not provide the update (HTTP ${response.status}).`)
  }

  private message(error: unknown, fallback: string): string {
    return error instanceof UpdateError || error instanceof ReleaseValidationError ? error.message : fallback
  }

  private set(state: UpdateState): void {
    this.current = state
    this.deps.onChange()
  }

  private canInstall(): boolean {
    if (process.platform !== 'win32' || !this.deps.isPackaged || this.deps.paths.profile !== 'portable') return false
    try {
      const launched = resolve(process.execPath)
      const expected = resolve(this.root, 'app', 'ZE Browser.exe')
      // JS realpath detects links; native realpath also expands Windows 8.3 names.
      if (
        parse(launched).root.toLowerCase() !== parse(expected).root.toLowerCase() ||
        realpathSync(launched).toLowerCase() !== launched.toLowerCase() ||
        realpathSync.native(launched).toLowerCase() !== expected.toLowerCase() ||
        !existsSync(this.runner) ||
        !existsSync(join(this.root, 'VERSION.txt')) ||
        lstatSync(this.root).isSymbolicLink() ||
        existsSync(join(this.root, '.ze-update-lock')) ||
        existsSync(join(this.root, '.ze-update-journal'))
      )
        return false
      accessSync(this.root, constants.W_OK)
      return true
    } catch (error) {
      this.deps.log.warn(`Could not verify the portable installation (${error instanceof Error ? error.name : 'unknown error'})`)
      return false
    }
  }

  private powerShell(): string {
    const windows = process.env.SystemRoot
    if (!windows) throw new UpdateError('Windows PowerShell could not be located.')
    return join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  }

  private runPowerShell(args: string[]): Promise<string> {
    return new Promise((done, reject) => {
      const child = spawn(this.powerShell(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
      let output = ''
      child.stdout.on('data', (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-8000)
      })
      child.stderr.on('data', (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-8000)
      })
      child.once('error', reject)
      child.once('exit', (code) =>
        code === 0 ? done(output.trim()) : reject(new UpdateError(`Update validation failed: ${output.trim().slice(-1500)}`)),
      )
    })
  }

  private async waitForUpdater(pid: number, version: string): Promise<void> {
    const file = join(this.root, '.ze-update-journal')
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline) {
      if (existsSync(file)) {
        const text = readFileSync(file, 'utf8')
        if (text.endsWith('\n')) {
          const value: unknown = JSON.parse(text.trim().split('\n').at(-1) ?? '')
          const parsed = handoffSchema.safeParse(value)
          if (parsed.success && parsed.data.updaterPid === pid && parsed.data.version === version) return
          throw new UpdateError('The updater handoff could not be verified.')
        }
      }
      await new Promise((done) => setTimeout(done, 50))
    }
    throw new UpdateError('The updater did not become ready. Your application was not closed. See data/updates/launcher.log.')
  }
}
