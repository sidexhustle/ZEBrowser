import { isValidLogin, LOGIN_LIMITS, type PortableLogin, type SavedLoginInfo } from '@core/domain/logins'
import { eq } from 'drizzle-orm'
import type { AppDatabase } from './database'
import { savedLogins } from './schema'

/** Encrypts saved passwords for the current Windows user (Electron safeStorage in the app). */
export interface SecretCipher {
  available(): boolean
  encrypt(text: string): string
  /** Throws when the secret was encrypted on another computer or for another Windows user. */
  decrypt(secret: string): string
}

/** A user-facing problem with saved passwords. */
export class LoginError extends Error {}

interface Row extends SavedLoginInfo {
  secret: string
  createdAt: number
}

const key = (accountId: string, origin: string, username: string) => `${accountId}\u0000${origin}\u0000${username}`

/**
 * Saved website passwords (kept in memory without plaintext, written through to SQLite). The
 * plaintext exists only while a password is filled, compared, exported or imported.
 */
export class LoginStore {
  private readonly rows = new Map<string, Row>()

  private constructor(
    private readonly db: AppDatabase,
    private readonly cipher: SecretCipher,
    private readonly newId: () => string,
  ) {}

  static async load(db: AppDatabase, cipher: SecretCipher, newId: () => string): Promise<LoginStore> {
    const store = new LoginStore(db, cipher, newId)
    const available = cipher.available()
    for (const row of await db.orm.select().from(savedLogins)) {
      let readable = false
      if (available) {
        try {
          cipher.decrypt(row.secret)
          readable = true
        } catch {
          // Copied from another computer or Windows user: listed as unreadable.
        }
      }
      store.rows.set(row.id, { ...row, readable })
    }
    return store
  }

  canStore(): boolean {
    return this.cipher.available()
  }

  list(): SavedLoginInfo[] {
    return [...this.rows.values()]
      .map(({ id, accountId, origin, username, updatedAt, readable }) => ({ id, accountId, origin, username, updatedAt, readable }))
      .sort((left, right) => left.origin.localeCompare(right.origin) || left.username.localeCompare(right.username))
  }

  get(id: string): SavedLoginInfo | undefined {
    const row = this.rows.get(id)
    return (
      row && {
        id: row.id,
        accountId: row.accountId,
        origin: row.origin,
        username: row.username,
        updatedAt: row.updatedAt,
        readable: row.readable,
      }
    )
  }

  find(accountId: string, origin: string, username: string): SavedLoginInfo | undefined {
    const row = [...this.rows.values()].find((item) => key(item.accountId, item.origin, item.username) === key(accountId, origin, username))
    return row && this.get(row.id)
  }

  /** The plaintext password, for filling or comparing. */
  password(id: string): string {
    const row = this.rows.get(id)
    if (!row) throw new LoginError('This saved password no longer exists.')
    if (!row.readable || !this.cipher.available()) {
      throw new LoginError(
        'This password was saved on another computer or for another Windows user and cannot be read here. Import it from a protected export file, or save it again.',
      )
    }
    return this.cipher.decrypt(row.secret)
  }

  /** Saves or updates the password of a username on a website; the account must already be saved. */
  save(
    entry: { accountId: string; origin: string; username: string; password: string },
    now = Date.now(),
  ): 'saved' | 'updated' | 'unchanged' {
    if (!isValidLogin(entry.username, entry.password)) throw new LoginError('This username or password cannot be saved.')
    if (!this.cipher.available()) throw new LoginError('Windows cannot encrypt passwords for this user, so passwords are not saved.')
    const existing = this.find(entry.accountId, entry.origin, entry.username)
    if (existing?.readable && this.password(existing.id) === entry.password) return 'unchanged'
    if (!existing && [...this.rows.values()].filter((row) => row.accountId === entry.accountId).length >= LOGIN_LIMITS.perAccount) {
      throw new LoginError('This account already has the maximum number of saved passwords.')
    }
    const secret = this.cipher.encrypt(entry.password)
    if (existing) {
      this.db.transaction([this.db.orm.update(savedLogins).set({ secret, updatedAt: now }).where(eq(savedLogins.id, existing.id))])
      const row = this.rows.get(existing.id)!
      this.rows.set(existing.id, { ...row, secret, updatedAt: now, readable: true })
      return 'updated'
    }
    const row: Row = {
      id: this.newId(),
      accountId: entry.accountId,
      origin: entry.origin,
      username: entry.username,
      secret,
      createdAt: now,
      updatedAt: now,
      readable: true,
    }
    this.db.transaction([
      this.db.orm.insert(savedLogins).values({
        id: row.id,
        accountId: row.accountId,
        origin: row.origin,
        username: row.username,
        secret,
        createdAt: now,
        updatedAt: now,
      }),
    ])
    this.rows.set(row.id, row)
    return 'saved'
  }

  delete(id: string): void {
    this.db.transaction([this.db.orm.delete(savedLogins).where(eq(savedLogins.id, id))])
    this.rows.delete(id)
  }

  /** Forgets the passwords of a deleted account (the database rows are removed with the account). */
  forgetAccount(accountId: string): void {
    for (const [id, row] of this.rows) if (row.accountId === accountId) this.rows.delete(id)
  }

  /** Readable passwords with their plaintext, for a protected export. */
  exportReadable(): { logins: PortableLogin[]; unreadable: number } {
    const logins: PortableLogin[] = []
    let unreadable = 0
    for (const row of this.rows.values()) {
      if (!row.readable) {
        unreadable += 1
        continue
      }
      logins.push({
        accountId: row.accountId,
        origin: row.origin,
        username: row.username,
        password: this.password(row.id),
        updatedAt: row.updatedAt,
      })
    }
    return { logins, unreadable }
  }

  /**
   * Adds passwords from a protected export. A password this computer already has for the same
   * account, website and username is kept (unless it cannot be read here, then it is replaced).
   */
  importMissing(logins: readonly PortableLogin[], now = Date.now()): { added: number; kept: number } {
    if (logins.length > 0 && !this.cipher.available())
      throw new LoginError('Windows cannot encrypt passwords for this user, so passwords are not saved.')
    let added = 0
    let kept = 0
    for (const login of logins) {
      const existing = this.find(login.accountId, login.origin, login.username)
      if (existing?.readable) {
        kept += 1
        continue
      }
      if (existing) this.delete(existing.id)
      this.save(login, Math.min(login.updatedAt, now))
      added += 1
    }
    return { added, kept }
  }
}
