import { isValidLogin, loginOrigin, type PortableLogin } from './logins'
import { normalizeUrl } from './navigation'
import { normalizeSettings } from './settings'
import { detectSiteId } from './sites'
import { ACCOUNT_COLORS, SITE_ICONS, type Account, type AccountGroup, type AppSettings, type WorkspaceConfig } from './types'

export const BACKUP_FORMAT = 'ze-browser-config'
/** 1: configuration (1.0). 2: optional saved passwords protected by a file password (1.1). */
export const BACKUP_VERSION = 2

/**
 * Saved passwords in a backup: JSON `{ logins: PortableLogin[] }` encrypted with AES-256-GCM under
 * a key derived from the file password with scrypt. The parameters are fixed: files with other
 * values are refused before any work is done.
 */
export interface ProtectedPasswords {
  count: number
  cipher: 'aes-256-gcm'
  kdf: 'scrypt'
  N: number
  r: number
  p: number
  salt: string
  iv: string
  tag: string
  data: string
}

export const PASSWORD_ENVELOPE = {
  cipher: 'aes-256-gcm',
  kdf: 'scrypt',
  N: 131_072,
  r: 8,
  p: 1,
  saltBytes: 16,
  ivBytes: 12,
  tagBytes: 16,
  maxDataBytes: 8 * 1024 * 1024,
  maxCount: 10_000,
} as const

/** Exported configuration: groups, accounts (with pictures) and settings; saved passwords only encrypted. */
export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  config: WorkspaceConfig
  passwords?: ProtectedPasswords
}

export function createBackup(config: WorkspaceConfig, now = new Date(), passwords?: ProtectedPasswords): BackupFile {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), config, ...(passwords ? { passwords } : {}) }
}

export interface BackupPreview {
  exportedAt: string | null
  groups: number
  accounts: number
  /** Number of protected saved passwords in the file, or null. */
  passwords: number | null
}

export type BackupParseResult =
  | { ok: true; config: WorkspaceConfig; preview: BackupPreview; warnings: string[]; passwords: ProtectedPasswords | null }
  | { ok: false; errors: string[] }

/** Decoded size of a canonical base64 string, or null. */
function base64Bytes(value: unknown): number | null {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(value)) return null
  return (value.length / 4) * 3 - (value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0)
}

const ENVELOPE_KEYS = ['count', 'cipher', 'kdf', 'N', 'r', 'p', 'salt', 'iv', 'tag', 'data']

function parsePasswords(raw: unknown): ProtectedPasswords | null {
  if (!isObject(raw) || Object.keys(raw).some((key) => !ENVELOPE_KEYS.includes(key))) return null
  const e = PASSWORD_ENVELOPE
  const data = base64Bytes(raw.data)
  const valid =
    typeof raw.count === 'number' &&
    Number.isInteger(raw.count) &&
    raw.count >= 0 &&
    raw.count <= e.maxCount &&
    raw.cipher === e.cipher &&
    raw.kdf === e.kdf &&
    raw.N === e.N &&
    raw.r === e.r &&
    raw.p === e.p &&
    base64Bytes(raw.salt) === e.saltBytes &&
    base64Bytes(raw.iv) === e.ivBytes &&
    base64Bytes(raw.tag) === e.tagBytes &&
    data !== null &&
    data <= e.maxDataBytes
  return valid ? (raw as unknown as ProtectedPasswords) : null
}

/**
 * Validates decrypted saved passwords: every entry must belong to an account of the file and to a
 * website where passwords are saved. Returns null when anything is wrong (the file is damaged).
 */
export function parsePortableLogins(
  value: unknown,
  expectedCount: number,
  accountIds: ReadonlySet<string>,
  allowLoopbackHttp: boolean,
): PortableLogin[] | null {
  if (!isObject(value) || !Array.isArray(value.logins) || value.logins.length !== expectedCount) return null
  const logins: PortableLogin[] = []
  for (const raw of value.logins) {
    if (!isObject(raw)) return null
    const { accountId, origin, username, password, updatedAt } = raw
    if (typeof accountId !== 'string' || !accountIds.has(accountId)) return null
    if (typeof origin !== 'string' || loginOrigin(origin, allowLoopbackHttp) !== origin) return null
    if (typeof username !== 'string' || typeof password !== 'string' || !isValidLogin(username, password)) return null
    if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt < 0) return null
    logins.push({ accountId, origin, username, password, updatedAt })
  }
  return logins
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Limits that keep a damaged or hostile file from creating unusable data. */
export const BACKUP_LIMITS = {
  fileBytes: 20 * 1024 * 1024,
  groups: 200,
  accounts: 1000,
  nameLength: 120,
  urlLength: 2048,
  avatarBytes: 512 * 1024,
} as const

/** Account and group identifiers become folder names of the login data: letters, digits and dashes only. */
export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/u

const AVATAR_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/iu

/** Validates a backup file. Problems that make it unsafe are errors; recoverable ones are warnings. */
export function parseBackup(input: string): BackupParseResult {
  // Editors such as Notepad may add a byte order mark.
  const text = input.replace(/^\uFEFF/u, '')
  if (text.length > BACKUP_LIMITS.fileBytes) {
    return { ok: false, errors: ['The file is too large to be a ZE Browser configuration file.'] }
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['The file is not valid JSON. Choose a file exported by ZE Browser.'] }
  }
  if (!isObject(data) || data.format !== BACKUP_FORMAT) {
    return { ok: false, errors: ['This is not a ZE Browser configuration file.'] }
  }
  if (typeof data.version !== 'number') return { ok: false, errors: ['The file has no format version.'] }
  if (!Number.isInteger(data.version)) return { ok: false, errors: [`Format version ${data.version} is not supported.`] }
  if (data.version > BACKUP_VERSION) {
    return {
      ok: false,
      errors: [`The file was created by a newer version of ZE Browser (format ${data.version}). Update the app to import it.`],
    }
  }
  if (data.version < 1) return { ok: false, errors: [`Format version ${data.version} is not supported.`] }

  const config = data.config
  if (!isObject(config) || !Array.isArray(config.groups) || !Array.isArray(config.accounts)) {
    return { ok: false, errors: ['The file does not contain groups and accounts.'] }
  }

  if (config.groups.length > BACKUP_LIMITS.groups || config.accounts.length > BACKUP_LIMITS.accounts) {
    return { ok: false, errors: ['The file contains more groups or accounts than ZE Browser supports.'] }
  }

  const errors: string[] = []
  const warnings: string[] = []
  const groups: AccountGroup[] = []
  const groupIds = new Set<string>()
  config.groups.forEach((raw, index) => {
    if (!isObject(raw) || typeof raw.id !== 'string' || typeof raw.name !== 'string' || !raw.name.trim()) {
      errors.push(`Group ${index + 1} has no id or name.`)
      return
    }
    if (!ID_PATTERN.test(raw.id) || raw.name.length > BACKUP_LIMITS.nameLength) {
      errors.push(`Group ${index + 1} has an invalid id or a name that is too long.`)
      return
    }
    if (groupIds.has(raw.id)) errors.push(`Group "${raw.name}" appears twice.`)
    groupIds.add(raw.id)
    groups.push({ id: raw.id, name: raw.name.trim(), collapsed: raw.collapsed === true })
  })

  const accounts: Account[] = []
  const accountIds = new Set<string>()
  config.accounts.forEach((raw, index) => {
    if (!isObject(raw) || typeof raw.id !== 'string' || typeof raw.name !== 'string' || !raw.name.trim()) {
      errors.push(`Account ${index + 1} has no id or name.`)
      return
    }
    const label = `Account "${raw.name.slice(0, BACKUP_LIMITS.nameLength)}"`
    if (!ID_PATTERN.test(raw.id) || raw.name.length > BACKUP_LIMITS.nameLength) {
      errors.push(`${label} has an invalid id or a name that is too long.`)
      return
    }
    if (accountIds.has(raw.id)) errors.push(`${label} appears twice.`)
    accountIds.add(raw.id)
    if (typeof raw.groupId !== 'string' || !groupIds.has(raw.groupId)) {
      errors.push(`${label} belongs to a group that is not in the file.`)
      return
    }
    const homeUrl = typeof raw.homeUrl === 'string' && raw.homeUrl.length <= BACKUP_LIMITS.urlLength ? normalizeUrl(raw.homeUrl) : null
    if (!homeUrl) {
      errors.push(`${label} has an invalid home page address.`)
      return
    }
    let color = raw.color as Account['color']
    if (!ACCOUNT_COLORS.includes(color)) {
      warnings.push(`${label}: unknown colour, "blue" will be used.`)
      color = 'blue'
    }
    let icon = raw.icon as Account['icon']
    if (icon !== undefined && !SITE_ICONS.includes(icon)) {
      warnings.push(`${label}: unknown website icon, the default icon will be used.`)
      icon = undefined
    }
    const imageSrc = isObject(raw.avatar) && raw.avatar.kind === 'image' && typeof raw.avatar.src === 'string' ? raw.avatar.src : null
    const validImage = imageSrc !== null && imageSrc.length <= BACKUP_LIMITS.avatarBytes && AVATAR_PATTERN.test(imageSrc)
    if (imageSrc !== null && !validImage) warnings.push(`${label}: the picture is not a supported image; initials will be used.`)
    const avatar = validImage
      ? { kind: 'image' as const, src: imageSrc }
      : {
          kind: 'initials' as const,
          text: isObject(raw.avatar) && typeof raw.avatar.text === 'string' ? raw.avatar.text.slice(0, 2) : undefined,
        }
    accounts.push({
      id: raw.id,
      groupId: raw.groupId,
      siteId: detectSiteId(homeUrl),
      name: raw.name.trim(),
      homeUrl,
      color,
      avatar,
      icon,
      neverSleep: raw.neverSleep === true,
      notifications: raw.notifications === 'badge-only' || raw.notifications === 'off' ? raw.notifications : 'all',
    })
  })

  if ('sessions' in config || 'cookies' in config || 'passwords' in config) {
    warnings.push('Login sessions, cookies and unprotected passwords in the file are ignored — they are never imported.')
  }

  const settings: AppSettings = normalizeSettings(config.settings)
  if (!isObject(config.settings)) warnings.push('The file has no settings; default settings will be used.')

  let passwords: ProtectedPasswords | null = null
  if (data.version >= 2 && data.passwords !== undefined) {
    passwords = parsePasswords(data.passwords)
    if (!passwords) errors.push('The saved passwords in the file are damaged.')
  }

  if (errors.length) return { ok: false, errors }
  if (accounts.length === 0) warnings.push('The file contains no accounts.')
  return {
    ok: true,
    config: { groups, accounts, settings },
    preview: {
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null,
      groups: groups.length,
      accounts: accounts.length,
      passwords: passwords?.count ?? null,
    },
    warnings,
    passwords,
  }
}
