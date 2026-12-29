import type { Session, WebContents } from 'electron'
import { MEDIA_PERMISSIONS, rememberedMediaDecision, requestedMediaKinds } from '@core/domain/media-permissions'
import { originOf } from '@core/domain/navigation'
import type { PromptInfo } from '@core/ipc/contract'

/** Questions owned by this controller (saved-password questions belong to LoginController). */
type PermissionPrompt = Exclude<PromptInfo, { kind: 'save-login' }>
import type { PermissionStore } from '../persistence/stores'
import type { Logger } from '../platform/logger'

/** Granted without asking (harmless, or always expected by websites). */
const ALWAYS_ALLOWED = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'mediaKeySystem'])

/**
 * Windows protocol handlers that have been abused to run code (e.g. "Follina") or that only
 * make sense inside the app. Never handed to the operating system, even if confirmed.
 */
const BLOCKED_PROTOCOLS = new Set([
  'file:',
  'javascript:',
  'vbscript:',
  'data:',
  'blob:',
  'app:',
  'about:',
  'chrome:',
  'devtools:',
  'shell:',
  'ms-msdt:',
  'search-ms:',
  'search:',
  'ms-officecmd:',
  'ms-appinstaller:',
  'ms-cxh:',
  'ms-cxh-full:',
])

/** Asked once per account and website; the answer can be remembered. Everything else is denied. */
const ASKABLE: Record<string, (mediaTypes: readonly string[]) => string> = {
  notifications: () => 'show notifications',
  media: (types) =>
    types.includes('video') && types.includes('audio')
      ? 'use your camera and microphone'
      : types.includes('video')
        ? 'use your camera'
        : 'use your microphone',
  geolocation: () => 'know your location',
  'clipboard-read': () => 'see text and images you copied',
}

interface PendingPrompt {
  info: PermissionPrompt
  webContentsId: number
  /** Called exactly once. */
  answer: (allow: boolean, remember: boolean) => void
}

export interface PermissionControllerDeps {
  store: PermissionStore
  log: Logger
  newPromptId: () => string
  /** Persists accounts before a decision referencing them is stored. */
  beforeRemember: () => void
  /** The user's notification preferences (app-wide switch and the account's setting). */
  allowsNotifications: (accountId: string) => boolean
  hasNotificationBridge: (contents: WebContents) => boolean
  /** A hidden page of the sign-in check: refused without asking, as nobody sees who asks. */
  isHiddenPage: (contents: WebContents) => boolean
  /** The tab a question from these web contents belongs to (shown in that tab's window). */
  questionTabOf: (contents: WebContents) => string | undefined
  onChange: () => void
}

/**
 * Website permissions per account session: explicit prompts, remembered answers and a deny-by-
 * default policy. Also handles requests to open other applications (mailto:, tel:, …), which
 * Electron routes through the same permission mechanism ("openExternal").
 */
export class PermissionController {
  private readonly prompts: PendingPrompt[] = []
  /** Pages currently allowed to use camera/microphone (protects them from automatic sleeping). */
  private readonly capturing = new Map<number, string>()
  private readonly notificationGrants = new Map<number, { accountId: string; origin: string }>()

  constructor(private readonly deps: PermissionControllerDeps) {}

  /** Session setup for an account. */
  configure(ses: Session, accountId: string): void {
    ses.setPermissionRequestHandler((contents, permission, callback, details) => {
      const requestingUrl = 'requestingUrl' in details && details.requestingUrl ? details.requestingUrl : contents.getURL()
      const origin = originOf(requestingUrl)
      if (this.deps.isHiddenPage(contents)) return callback(false)
      if (ALWAYS_ALLOWED.has(permission)) return callback(true)
      if (permission === 'openExternal') {
        const url = 'externalURL' in details && typeof details.externalURL === 'string' ? details.externalURL : ''
        return this.askExternal(contents, accountId, origin, url, callback)
      }
      const describe = ASKABLE[permission]
      if (!describe || !origin.startsWith('http')) return callback(false)
      // Pop-ups switched off by the user: denied without asking.
      if (
        permission === 'notifications' &&
        (!this.deps.allowsNotifications(accountId) ||
          !this.deps.hasNotificationBridge(contents) ||
          origin !== originOf(contents.getURL()) ||
          ('isMainFrame' in details && !details.isMainFrame))
      )
        return callback(false)
      const mediaTypes = 'mediaTypes' in details && Array.isArray(details.mediaTypes) ? (details.mediaTypes as string[]) : []
      const mediaKinds = requestedMediaKinds(mediaTypes)
      const remembered =
        permission === 'media'
          ? rememberedMediaDecision(mediaKinds, (name) => this.deps.store.get(accountId, origin, name))
          : this.deps.store.get(accountId, origin, permission)
      const decide = (allow: boolean) => {
        if (allow && permission === 'media') this.capturing.set(contents.id, accountId)
        if (allow && permission === 'notifications') this.notificationGrants.set(contents.id, { accountId, origin })
        callback(allow)
      }
      if (remembered !== undefined) return decide(remembered)
      this.enqueue(
        { id: this.deps.newPromptId(), kind: 'permission', accountId, origin, permission, description: describe(mediaTypes) },
        contents,
        (allow, remember) => {
          if (remember) {
            this.deps.beforeRemember()
            // Camera and microphone are remembered separately, only for the devices asked for.
            const names = permission === 'media' ? mediaKinds.map((kind) => MEDIA_PERMISSIONS[kind]) : [permission]
            for (const name of names) this.deps.store.remember({ accountId, origin, permission: name, allow })
          }
          decide(allow)
        },
      )
    })
    ses.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => {
      if (contents && this.deps.isHiddenPage(contents)) return false
      if (ALWAYS_ALLOWED.has(permission)) return true
      if (!ASKABLE[permission]) return false
      // Also consulted when a page shows a notification, so earlier permission no longer applies.
      if (permission === 'notifications')
        return details.isMainFrame && contents !== null && this.canNotify(contents, accountId, originOf(requestingOrigin))
      if (permission === 'media') {
        const kind = details.mediaType === 'audio' || details.mediaType === 'video' ? details.mediaType : null
        return kind !== null && this.deps.store.get(accountId, originOf(requestingOrigin), MEDIA_PERMISSIONS[kind]) === true
      }
      return this.deps.store.get(accountId, originOf(requestingOrigin), permission) === true
    })
    ses.setDevicePermissionHandler(() => false)
    // Screen capture is refused: Electron grants "display-capture" for getDisplayMedia() and for the
    // legacy getUserMedia({ chromeMediaSource }) alike, and the legacy request would capture the
    // source the website names instead of the one the user chose (security review 2026-12-19).
    ses.setDisplayMediaRequestHandler((_request, callback) => callback({}))
  }

  list(): PromptInfo[] {
    return this.prompts.map((prompt) => prompt.info)
  }

  respond(promptId: string, allow: boolean, remember: boolean): void {
    const index = this.prompts.findIndex((prompt) => prompt.info.id === promptId)
    if (index < 0) return
    const [prompt] = this.prompts.splice(index, 1)
    prompt.answer(allow, remember && prompt.info.kind === 'permission')
    this.deps.onChange()
  }

  isCapturing(accountId: string): boolean {
    return [...this.capturing.values()].includes(accountId)
  }

  canNotify(contents: WebContents, accountId: string, origin: string): boolean {
    if (this.deps.isHiddenPage(contents)) return false
    if (!this.deps.allowsNotifications(accountId) || !this.deps.hasNotificationBridge(contents)) return false
    const remembered = this.deps.store.get(accountId, origin, 'notifications')
    if (remembered !== undefined) return remembered
    const grant = this.notificationGrants.get(contents.id)
    return grant?.accountId === accountId && grant.origin === origin
  }

  revoke(accountId: string, origin: string, permission: string): void {
    this.deps.store.revoke(accountId, origin, permission)
    if (permission === 'notifications')
      for (const [id, grant] of this.notificationGrants) {
        if (grant.accountId === accountId && grant.origin === origin) this.notificationGrants.delete(id)
      }
  }

  /** A page navigated away or closed: its camera/microphone use ended. */
  pageReset(webContentsId: number): void {
    this.capturing.delete(webContentsId)
    this.notificationGrants.delete(webContentsId)
  }

  /** Denies and removes prompts of pages that are gone. */
  dropForPage(webContentsId: number): void {
    this.capturing.delete(webContentsId)
    this.notificationGrants.delete(webContentsId)
    const dropped = this.prompts.filter((prompt) => prompt.webContentsId === webContentsId)
    if (dropped.length === 0) return
    for (const prompt of dropped) {
      this.prompts.splice(this.prompts.indexOf(prompt), 1)
      prompt.answer(false, false)
    }
    this.deps.onChange()
  }

  forgetAccount(accountId: string): void {
    for (const prompt of this.prompts.filter((item) => item.info.accountId === accountId)) this.respond(prompt.info.id, false, false)
    this.deps.store.forgetAccount(accountId)
    for (const [id, grant] of this.notificationGrants) if (grant.accountId === accountId) this.notificationGrants.delete(id)
  }

  /** Asks before handing a link to another application (mailto:, tel:, skype:, …). */
  askExternal(contents: WebContents, accountId: string, origin: string, url: string, callback: (allow: boolean) => void): void {
    let protocol: string
    try {
      protocol = new URL(url).protocol
    } catch {
      return callback(false)
    }
    if (BLOCKED_PROTOCOLS.has(protocol.toLowerCase())) {
      this.deps.log.warn(`blocked a request to open ${protocol} links`)
      return callback(false)
    }
    this.enqueue({ id: this.deps.newPromptId(), kind: 'external', accountId, origin, url, protocol }, contents, (allow) => callback(allow))
  }

  private enqueue(info: PermissionPrompt, contents: WebContents, answer: PendingPrompt['answer']): void {
    const tabId = this.deps.questionTabOf(contents)
    this.prompts.push({ info: tabId ? { ...info, tabId } : info, webContentsId: contents.id, answer })
    contents.once('destroyed', () => this.dropForPage(contents.id))
    this.deps.log.info(`asking: ${info.kind === 'permission' ? info.permission : info.protocol} for ${info.origin}`)
    this.deps.onChange()
  }
}
