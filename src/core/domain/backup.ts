import type { FileItem } from './bookmark-html'
import { BOOKMARK_LIMITS, bookmarkIcon, bookmarkTitle, bookmarkUrl, childrenOf, type BookmarkNode } from './bookmarks'
import { isLoopback } from './images'
import { isValidLogin, loginOrigin, type PortableLogin } from './logins'
import { MEDIA_PERMISSIONS } from './media-permissions'
import { normalizeUrl } from './navigation'
import { normalizeSettings } from './settings'
import { detectSiteId } from './sites'
import { ACCOUNT_COLORS, SITE_ICONS, type Account, type AccountGroup, type AppSettings, type WorkspaceConfig } from './types'

export const BACKUP_FORMAT = 'ze-browser-config'
/**
 * 1: configuration (1.0). 2: optional saved passwords protected by a file password (1.1); optional
 * bookmarks, open tabs and website permissions (1.7) — older versions ignore them.
 */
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

/** A bookmark or folder in a backup; the top level is the bookmarks bar. */
export interface BackupBookmark {
  title: string
  /** Links only. */
  url?: string
  icon?: string
  addedAt?: number
  /** Folders only. */
  children?: BackupBookmark[]
  /** Account group of an item on the bookmarks bar (kept for reference; restored bookmarks get no group). */
  groupId?: string
}

/** The open tabs of one account (addresses and titles only). */
export interface BackupTabs {
  tabs: { url: string; title: string }[]
  /** Index of the tab shown. */
  active: number
}

/** A remembered answer to a website's permission request. */
export interface BackupPermission {
  accountId: string
  origin: string
  permission: string
  allow: boolean
}

/** Permissions whose answers are remembered (see the permission controller). */
export const REMEMBERED_PERMISSIONS: readonly string[] = [
  'notifications',
  MEDIA_PERMISSIONS.audio,
  MEDIA_PERMISSIONS.video,
  'geolocation',
  'clipboard-read',
]

/** Everything else a backup carries besides the configuration (never cookies or website storage). */
export interface BackupExtras {
  bookmarks?: BackupBookmark[]
  tabs?: Record<string, BackupTabs>
  permissions?: BackupPermission[]
}

/**
 * Exported configuration: groups, accounts (with pictures), settings, bookmarks, open tabs and
 * website permissions; saved passwords only encrypted. Never cookies, website storage, history,
 * zoom levels, window position or downloads.
 */
export interface BackupFile extends BackupExtras {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  config: WorkspaceConfig
  passwords?: ProtectedPasswords
}

export function createBackup(
  config: WorkspaceConfig,
  now = new Date(),
  passwords?: ProtectedPasswords,
  extras: BackupExtras = {},
): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    config,
    ...(passwords ? { passwords } : {}),
    ...extras,
  }
}

/** The bookmarks as a backup tree, starting at the bookmarks bar. */
export function backupBookmarks(nodes: readonly BookmarkNode[]): BackupBookmark[] {
  const tree = (parentId: string | null): BackupBookmark[] =>
    childrenOf(nodes, parentId).map((node) => ({
      ...(node.kind === 'folder'
        ? { title: node.title, addedAt: node.addedAt, children: tree(node.id) }
        : { title: node.title, url: node.url, ...(node.icon ? { icon: node.icon } : {}), addedAt: node.addedAt }),
      ...(node.groupId ? { groupId: node.groupId } : {}),
    }))
  return tree(null)
}

export interface BackupPreview {
  exportedAt: string | null
  groups: number
  accounts: number
  /** Number of protected saved passwords in the file, or null. */
  passwords: number | null
}

export interface BackupContent {
  /** Bookmarks of the file in the shape of an imported bookmarks file (top level: the bar's items). */
  bookmarks: FileItem[]
  bookmarkCount: number
  tabs: Record<string, BackupTabs>
  permissions: BackupPermission[]
}

export type BackupParseResult =
  | {
      ok: true
      config: WorkspaceConfig
      preview: BackupPreview
      warnings: string[]
      passwords: ProtectedPasswords | null
      content: BackupContent
    }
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
  /** Bookmarks with their icons can make a file large (older versions read up to 20 MB). */
  fileBytes: 64 * 1024 * 1024,
  groups: 200,
  accounts: 1000,
  nameLength: 120,
  urlLength: 2048,
  avatarBytes: 512 * 1024,
  tabsPerAccount: 100,
  tabs: 5000,
  permissions: 10_000,
} as const

/** Account and group identifiers become folder names of the login data: letters, digits and dashes only. */
export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/u

const AVATAR_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/iu

/** Bookmarks of a backup, checked with the same rules as bookmarks added in the app. */
function parseBookmarks(raw: unknown, warnings: string[], errors: string[]): { items: FileItem[]; count: number } {
  if (raw === undefined) return { items: [], count: 0 }
  if (!Array.isArray(raw)) {
    errors.push('The bookmarks in the file are damaged.')
    return { items: [], count: 0 }
  }
  let count = 0
  let skipped = 0
  let tooDeep = false
  const visit = (list: unknown[], depth: number): FileItem[] => {
    const items: FileItem[] = []
    for (const entry of list) {
      if (count > BOOKMARK_LIMITS.nodes) break
      if (!isObject(entry) || typeof entry.title !== 'string') {
        skipped += 1
        continue
      }
      const addedAt = typeof entry.addedAt === 'number' && Number.isFinite(entry.addedAt) && entry.addedAt >= 0 ? entry.addedAt : undefined
      if (Array.isArray(entry.children)) {
        if (depth > BOOKMARK_LIMITS.depth) {
          tooDeep = true
          continue
        }
        count += 1
        items.push({
          kind: 'folder',
          title: bookmarkTitle(entry.title),
          addedAt,
          toolbar: false,
          children: visit(entry.children, depth + 1),
        })
        continue
      }
      const url = typeof entry.url === 'string' ? bookmarkUrl(entry.url) : null
      if (!url) {
        skipped += 1
        continue
      }
      count += 1
      const icon = bookmarkIcon(typeof entry.icon === 'string' ? entry.icon : undefined)
      items.push({ kind: 'link', title: bookmarkTitle(entry.title), url, ...(icon ? { icon } : {}), addedAt })
    }
    return items
  }
  const items = visit(raw, 1)
  if (count > BOOKMARK_LIMITS.nodes)
    errors.push(`The file contains more than ${BOOKMARK_LIMITS.nodes.toLocaleString('en-US')} bookmarks and folders.`)
  if (tooDeep) errors.push(`The bookmarks in the file are nested more than ${BOOKMARK_LIMITS.depth} levels deep.`)
  if (skipped > 0) warnings.push(`${skipped} bookmark(s) without a usable web address are skipped.`)
  return { items, count }
}

/** Open tabs of the file's accounts: web addresses only, at most 100 per account and 5,000 in total. */
function parseTabs(raw: unknown, accountIds: ReadonlySet<string>, warnings: string[]): Record<string, BackupTabs> {
  const result: Record<string, BackupTabs> = {}
  if (!isObject(raw)) return result
  let total = 0
  let dropped = 0
  for (const [accountId, value] of Object.entries(raw)) {
    if (!accountIds.has(accountId) || !isObject(value) || !Array.isArray(value.tabs)) continue
    const tabs: BackupTabs['tabs'] = []
    let active = 0
    value.tabs.forEach((tab, index) => {
      const url = isObject(tab) && typeof tab.url === 'string' && tab.url.length <= BACKUP_LIMITS.urlLength ? normalizeUrl(tab.url) : null
      const parsed = url ? new URL(url) : null
      if (
        !url ||
        !parsed ||
        parsed.username ||
        parsed.password ||
        tabs.length >= BACKUP_LIMITS.tabsPerAccount ||
        total >= BACKUP_LIMITS.tabs
      ) {
        dropped += 1
        return
      }
      if (index === value.active) active = tabs.length
      const title = isObject(tab) && typeof tab.title === 'string' ? tab.title.slice(0, 1000) : ''
      tabs.push({ url, title: title || parsed.hostname })
      total += 1
    })
    if (tabs.length > 0) result[accountId] = { tabs, active }
  }
  if (dropped > 0) warnings.push(`${dropped} open tab(s) in the file cannot be restored and are skipped.`)
  return result
}

/** Remembered website permission answers of the file's accounts, for web origins only. */
function parsePermissions(
  raw: unknown,
  accountIds: ReadonlySet<string>,
  allowLoopbackHttp: boolean,
  warnings: string[],
): BackupPermission[] {
  if (!Array.isArray(raw)) return []
  const result: BackupPermission[] = []
  const seen = new Set<string>()
  let dropped = 0
  for (const entry of raw) {
    const decision = permissionOf(entry, accountIds, allowLoopbackHttp)
    const key = decision ? `${decision.accountId}\u0000${decision.origin}\u0000${decision.permission}` : ''
    if (!decision || seen.has(key) || result.length >= BACKUP_LIMITS.permissions) {
      dropped += 1
      continue
    }
    seen.add(key)
    result.push(decision)
  }
  if (dropped > 0) warnings.push(`${dropped} website permission answer(s) in the file cannot be restored and are skipped.`)
  return result
}

/** One remembered answer of the file, or null when it cannot be restored. */
function permissionOf(entry: unknown, accountIds: ReadonlySet<string>, allowLoopbackHttp: boolean): BackupPermission | null {
  if (!isObject(entry)) return null
  const { accountId, origin, permission, allow } = entry
  if (typeof accountId !== 'string' || !accountIds.has(accountId)) return null
  if (typeof permission !== 'string' || !REMEMBERED_PERMISSIONS.includes(permission) || typeof allow !== 'boolean') return null
  if (typeof origin !== 'string' || !isWebOrigin(origin, allowLoopbackHttp)) return null
  return { accountId, origin, permission, allow }
}

/** An https origin written exactly as browsers write it (http only for the loopback test site). */
function isWebOrigin(origin: string, allowLoopbackHttp: boolean): boolean {
  if (origin.length > BACKUP_LIMITS.urlLength) return false
  try {
    const url = new URL(origin)
    if (url.origin !== origin) return false
    return url.protocol === 'https:' || (allowLoopbackHttp && url.protocol === 'http:' && isLoopback(url.hostname))
  } catch {
    return false
  }
}

/** Validates a backup file. Problems that make it unsafe are errors; recoverable ones are warnings. */
export function parseBackup(input: string, options: { allowLoopbackHttp?: boolean } = {}): BackupParseResult {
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

  const bookmarks = parseBookmarks(data.bookmarks, warnings, errors)
  const tabs = parseTabs(data.tabs, accountIds, warnings)
  const permissions = parsePermissions(data.permissions, accountIds, options.allowLoopbackHttp === true, warnings)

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
    content: { bookmarks: bookmarks.items, bookmarkCount: bookmarks.count, tabs, permissions },
  }
}
