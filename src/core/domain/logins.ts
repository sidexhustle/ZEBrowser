/**
 * Saved website passwords (owner request 2026-12-19): pure rules shared by the main process, the
 * website preload and the UI. The password itself never reaches the UI or other websites.
 */

export const LOGIN_LIMITS = { username: 256, password: 1024, perAccount: 500 } as const

/** What the UI may know about a saved login — never the password. */
export interface SavedLoginInfo {
  id: string
  accountId: string
  /** Exact website origin, e.g. https://www.facebook.com. */
  origin: string
  username: string
  updatedAt: number
  /** False when the password was encrypted on another computer or for another Windows user. */
  readable: boolean
}

/** A saved login with its password, as carried in a protected backup file. */
export interface PortableLogin {
  accountId: string
  origin: string
  username: string
  password: string
  updatedAt: number
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])

/**
 * The origin under which a password may be saved and filled: HTTPS websites only (plain HTTP
 * would send it unprotected). Automated tests use the local test site over loopback HTTP.
 */
export function loginOrigin(url: string, allowLoopbackHttp: boolean): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.username || parsed.password) return null
  if (parsed.protocol === 'https:') return parsed.origin
  if (parsed.protocol === 'http:' && allowLoopbackHttp && LOOPBACK.has(parsed.hostname)) return parsed.origin
  return null
}

export function isValidLogin(username: string, password: string): boolean {
  return username.length <= LOGIN_LIMITS.username && password.length > 0 && password.length <= LOGIN_LIMITS.password
}
