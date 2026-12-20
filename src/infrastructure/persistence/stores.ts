import { LEGACY_MEDIA_PERMISSION } from '@core/domain/media-permissions'
import type { PermissionDecision } from '@core/ipc/contract'
import { and, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from './database'
import { meta, pendingProfileDeletions, sitePermissions } from './schema'

const key = (accountId: string, origin: string, permission: string) => `${accountId}\u0000${origin}\u0000${permission}`

/** Remembered answers to website permission requests (kept in memory, written through to SQLite). */
export class PermissionStore {
  private readonly decisions = new Map<string, PermissionDecision>()

  private constructor(private readonly db: AppDatabase) {}

  static async load(db: AppDatabase): Promise<PermissionStore> {
    const store = new PermissionStore(db)
    // Answers that allowed camera and microphone together are asked again, per device.
    db.transaction([db.orm.delete(sitePermissions).where(eq(sitePermissions.permission, LEGACY_MEDIA_PERMISSION))])
    for (const row of await db.orm.select().from(sitePermissions)) {
      store.decisions.set(key(row.accountId, row.origin, row.permission), {
        accountId: row.accountId,
        origin: row.origin,
        permission: row.permission,
        allow: row.allow,
      })
    }
    return store
  }

  get(accountId: string, origin: string, permission: string): boolean | undefined {
    return this.decisions.get(key(accountId, origin, permission))?.allow
  }

  list(): PermissionDecision[] {
    return [...this.decisions.values()]
  }

  /** The account must already be saved (the table references it). */
  remember(decision: PermissionDecision, now = Date.now()): void {
    this.db.transaction([
      this.db.orm
        .insert(sitePermissions)
        .values({ ...decision, decidedAt: now })
        .onConflictDoUpdate({
          target: [sitePermissions.accountId, sitePermissions.origin, sitePermissions.permission],
          set: { allow: sql`excluded.allow`, decidedAt: sql`excluded.decided_at` },
        }),
    ])
    this.decisions.set(key(decision.accountId, decision.origin, decision.permission), decision)
  }

  /**
   * Gives a duplicated account the remembered answers (allowed and blocked) of its original, in one
   * transaction; the cache changes only after it succeeded. The copy must already be saved.
   */
  copyAccount(fromAccountId: string, toAccountId: string, now = Date.now()): number {
    const copies = this.list()
      .filter((decision) => decision.accountId === fromAccountId)
      .map((decision) => ({ ...decision, accountId: toAccountId }))
    if (copies.length === 0) return 0
    this.db.transaction([this.db.orm.insert(sitePermissions).values(copies.map((decision) => ({ ...decision, decidedAt: now })))])
    for (const decision of copies) this.decisions.set(key(decision.accountId, decision.origin, decision.permission), decision)
    return copies.length
  }

  /**
   * Adds answers from a backup where this computer has none (answers given here are kept), in one
   * transaction; the accounts must already be saved. Returns how many were added.
   */
  importMissing(decisions: readonly PermissionDecision[], now = Date.now()): number {
    const added = decisions.filter((decision) => !this.decisions.has(key(decision.accountId, decision.origin, decision.permission)))
    if (added.length === 0) return 0
    const queries = []
    for (let start = 0; start < added.length; start += 500) {
      queries.push(
        this.db.orm.insert(sitePermissions).values(added.slice(start, start + 500).map((decision) => ({ ...decision, decidedAt: now }))),
      )
    }
    this.db.transaction(queries)
    for (const decision of added) this.decisions.set(key(decision.accountId, decision.origin, decision.permission), decision)
    return added.length
  }

  revoke(accountId: string, origin: string, permission: string): void {
    this.db.transaction([
      this.db.orm
        .delete(sitePermissions)
        .where(
          and(eq(sitePermissions.accountId, accountId), eq(sitePermissions.origin, origin), eq(sitePermissions.permission, permission)),
        ),
    ])
    this.decisions.delete(key(accountId, origin, permission))
  }

  /** Forgets decisions of a deleted account (the database rows are removed with the account). */
  forgetAccount(accountId: string): void {
    for (const [entryKey, decision] of this.decisions) if (decision.accountId === accountId) this.decisions.delete(entryKey)
  }
}

/** Login-data folders of deleted accounts that still have to be removed from disk. */
export class PendingDeletions {
  constructor(private readonly db: AppDatabase) {}

  async list(): Promise<string[]> {
    return (await this.db.orm.select().from(pendingProfileDeletions)).map((row) => row.accountId)
  }

  add(accountId: string, now = Date.now()): void {
    this.db.transaction([this.db.orm.insert(pendingProfileDeletions).values({ accountId, requestedAt: now }).onConflictDoNothing()])
  }

  remove(accountId: string): void {
    this.db.transaction([this.db.orm.delete(pendingProfileDeletions).where(eq(pendingProfileDeletions.accountId, accountId))])
  }
}

/** Small machine-specific values (window position) that are not part of exported configuration. */
export class MetaStore {
  constructor(private readonly db: AppDatabase) {}

  async getJson<T>(name: string): Promise<T | null> {
    const row = await this.db.orm.select().from(meta).where(eq(meta.key, name)).get()
    if (!row) return null
    try {
      return JSON.parse(row.value) as T
    } catch {
      return null
    }
  }

  setJson(name: string, value: unknown): void {
    this.db.transaction([
      this.db.orm
        .insert(meta)
        .values({ key: name, value: JSON.stringify(value) })
        .onConflictDoUpdate({ target: meta.key, set: { value: sql`excluded.value` } }),
    ])
  }
}
