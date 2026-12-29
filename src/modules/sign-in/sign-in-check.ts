import { NO_SIGN_IN_CHECK, type SignInCheckState, type SignInFinding, type SignInResult } from '@core/domain/sign-in'
import type { AccountId } from '@core/domain/types'

/** Looks at an account's website. Aborting must release its pages at once, before the promise settles. */
export interface SignInProbe {
  probe(accountId: AccountId, homeUrl: string, signal: AbortSignal): Promise<SignInFinding>
}

export interface SignInCheckDeps {
  probe: SignInProbe
  /** Accounts in display order. */
  accounts: () => readonly { id: AccountId; homeUrl: string }[]
  now: () => number
  onChange: () => void
}

/** Websites looked at together: fast enough for dozens of accounts without loading them all at once. */
const CONCURRENT = 3

interface Run {
  queue: AccountId[]
  active: Map<AccountId, { homeUrl: string; abort: AbortController }>
  total: number
  checked: number
}

/**
 * Finds the accounts that are not signed in, only when the user asks. Results stay in memory and
 * are dropped when they no longer describe the account (deleted, data cleared, other address).
 */
export class SignInCheck {
  private status: SignInCheckState['status'] = 'idle'
  private run: Run = { queue: [], active: new Map(), total: 0, checked: 0 }
  private readonly results = new Map<AccountId, { homeUrl: string; finding: SignInFinding }>()
  private finishedAt: number | null = null

  constructor(private readonly deps: SignInCheckDeps) {}

  state(): SignInCheckState {
    if (this.status === 'idle') return NO_SIGN_IN_CHECK
    const results = this.deps.accounts().flatMap(({ id }): SignInResult[] => {
      const result = this.results.get(id)
      return result ? [{ ...result.finding, accountId: id }] : []
    })
    return { status: this.status, total: this.run.total, checked: this.run.checked, results, finishedAt: this.finishedAt }
  }

  /** Checks all accounts, or only the given one (the other results stay). Does nothing while a check runs. */
  start(accountId?: AccountId): void {
    if (this.status === 'running') return
    const ids = this.deps
      .accounts()
      .map((account) => account.id)
      .filter((id) => accountId === undefined || id === accountId)
    if (ids.length === 0) return
    if (accountId === undefined) this.results.clear()
    const run: Run = { queue: ids, active: new Map(), total: ids.length, checked: 0 }
    this.run = run
    this.status = 'running'
    for (let worker = 0; worker < CONCURRENT; worker += 1) void this.work(run)
    this.deps.onChange()
  }

  /** Ends the check; the results found so far stay. */
  stop(): void {
    if (this.status !== 'running') return
    this.run.queue = []
    for (const { abort } of this.run.active.values()) abort.abort()
    this.run.active.clear()
    this.finish('stopped')
  }

  /** The account is deleted or its website data is cleared: its page closes now and its result is dropped. */
  forget(accountId: AccountId): void {
    const known = this.results.delete(accountId)
    const { run } = this
    const queued = run.queue.indexOf(accountId)
    const active = run.active.get(accountId)
    if (queued >= 0) run.queue.splice(queued, 1)
    active?.abort.abort()
    run.active.delete(accountId)
    if (queued >= 0 || active) run.total -= 1
    this.finishIfEmpty()
    if (known || queued >= 0 || active) this.deps.onChange()
  }

  /** Accounts were changed: what was found at another address, or for a deleted account, no longer counts. */
  reconcile(): void {
    if (this.status === 'idle') return
    const addresses = new Map(this.deps.accounts().map((account) => [account.id, account.homeUrl]))
    for (const [id, { homeUrl }] of [...this.results, ...this.run.active]) if (addresses.get(id) !== homeUrl) this.forget(id)
    for (const id of [...this.run.queue]) if (!addresses.has(id)) this.forget(id)
  }

  private async work(run: Run): Promise<void> {
    for (let id = run.queue.shift(); id !== undefined; id = run.queue.shift()) {
      const accountId = id
      // Read when its turn comes: opening the session of a deleted account would create its folder again.
      const account = this.deps.accounts().find((item) => item.id === accountId)
      if (!account) {
        run.total -= 1
        continue
      }
      const { homeUrl } = account
      const abort = new AbortController()
      run.active.set(accountId, { homeUrl, abort })
      const finding = await this.deps.probe
        .probe(accountId, homeUrl, abort.signal)
        .catch((): SignInFinding => ({ status: 'unknown', reason: 'The website could not be checked.' }))
      // Stopped or forgotten meanwhile.
      if (abort.signal.aborted) continue
      run.active.delete(accountId)
      run.checked += 1
      this.results.set(accountId, { homeUrl, finding })
      this.deps.onChange()
    }
    if (run === this.run) this.finishIfEmpty()
  }

  private finishIfEmpty(): void {
    if (this.status === 'running' && this.run.queue.length === 0 && this.run.active.size === 0) this.finish('done')
  }

  private finish(status: 'done' | 'stopped'): void {
    this.status = status
    this.finishedAt = this.deps.now()
    this.deps.onChange()
  }
}
