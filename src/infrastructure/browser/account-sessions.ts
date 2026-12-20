import { session, type Session } from 'electron'

/** Each account has its own persistent Chromium partition: data/browser/Partitions/<account id>. */
export const partitionFor = (accountId: string) => `persist:${accountId}`

/** Configures a newly opened account session (permissions, downloads, adblock …). */
export type SessionSetup = (session: Session, accountId: string) => void

/**
 * Opens account sessions on first use and applies every registered setup exactly once, so all
 * pages and popups of an account share one isolated, fully configured session.
 */
export class AccountSessions {
  private readonly opened = new Map<string, Session>()
  private readonly setups: SessionSetup[] = []

  /** Registers configuration for all sessions, including ones already open. */
  use(setup: SessionSetup): void {
    this.setups.push(setup)
    for (const [accountId, ses] of this.opened) setup(ses, accountId)
  }

  get(accountId: string): Session {
    let ses = this.opened.get(accountId)
    if (!ses) {
      ses = session.fromPartition(partitionFor(accountId))
      this.opened.set(accountId, ses)
      for (const setup of this.setups) setup(ses, accountId)
    }
    return ses
  }

  /** The session if it was opened during this run (its files are then in use). */
  peek(accountId: string): Session | undefined {
    return this.opened.get(accountId)
  }

  all(): [string, Session][] {
    return [...this.opened]
  }

  /** Writes cookies and website storage to disk (called before quitting). */
  async flushAll(): Promise<void> {
    await Promise.all(
      [...this.opened.values()].map(async (ses) => {
        ses.flushStorageData()
        await ses.cookies.flushStore()
      }),
    )
  }
}
