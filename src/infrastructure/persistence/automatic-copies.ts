import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { assertIntact, timestamp } from './database'

const COPY_PATTERN = /^application-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.db$/u

export interface AutomaticCopiesOptions {
  sqlite: DatabaseSync
  /** `data/backups/automatic` */
  dir: string
  log: { info(message: string): void; warn(message: string, error?: unknown): void }
  /** Copies kept; older ones are deleted. */
  keep?: number
  /** Quiet period after the last configuration change before a copy is made. */
  delayMs?: number
  now?: () => Date
}

/**
 * Known-good copies of the settings database, used to recover if the database is ever damaged.
 * A copy is made shortly after configuration changes (accounts, groups, settings) and when the
 * app closes with changes not yet copied. Every copy is verified before it is published.
 */
export class AutomaticCopies {
  private timer: NodeJS.Timeout | null = null
  /** Copies run one after another; `copy` never rejects. */
  private chain: Promise<void> = Promise.resolve()
  private pending = false

  constructor(private readonly options: AutomaticCopiesOptions) {}

  /** Names of the published copies, newest first. */
  list(): string[] {
    let names: string[]
    try {
      names = readdirSync(this.options.dir)
    } catch {
      return []
    }
    return names.filter((name) => COPY_PATTERN.test(name)).sort((a, b) => b.localeCompare(a))
  }

  /** Called after configuration changes were saved. */
  noteChange(): void {
    this.pending = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.copyIfPending()
    }, this.options.delayMs ?? 60_000)
  }

  /** Makes the first copy if none exists yet (for data created before copies existed). */
  ensureOne(): void {
    if (this.list().length === 0) this.noteChange()
  }

  /** Makes any pending copy now and waits until copying has finished (on close). */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    return this.copyIfPending()
  }

  /** Makes a copy now (for example before a configuration import replaces data) and waits for it. */
  copyNow(): Promise<void> {
    this.pending = true
    return this.flush()
  }

  private copyIfPending(): Promise<void> {
    this.chain = this.chain.then(async () => {
      if (!this.pending) return
      this.pending = false
      await this.copy()
    })
    return this.chain
  }

  private async copy(): Promise<void> {
    const { dir, log } = this.options
    const target = join(dir, `application-${timestamp(this.options.now?.() ?? new Date())}.db`)
    const partial = `${target}.partial`
    try {
      mkdirSync(dir, { recursive: true })
      await backup(this.options.sqlite, partial)
      const copy = new DatabaseSync(partial, { readOnly: true })
      try {
        assertIntact(copy)
      } finally {
        copy.close()
      }
      renameSync(partial, target)
      log.info(`automatic copy of the settings saved: ${target}`)
      this.prune()
    } catch (error) {
      rmSync(partial, { force: true })
      log.warn('the automatic copy of the settings could not be made', error)
    }
  }

  private prune(): void {
    const keep = this.options.keep ?? 5
    for (const name of this.list().slice(keep)) rmSync(join(this.options.dir, name), { force: true })
    // Left over if the app was killed while copying.
    for (const name of readdirSync(this.options.dir)) {
      if (name.endsWith('.db.partial')) rmSync(join(this.options.dir, name), { force: true })
    }
  }
}
