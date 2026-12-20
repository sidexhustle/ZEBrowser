import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  app,
  ipcMain,
  nativeImage,
  Notification,
  shell,
  type BrowserWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type Session,
  type WebContents,
} from 'electron'
import { z } from 'zod'
import { isWebUrl, originOf } from '@core/domain/navigation'
import type { Account } from '@core/domain/types'
import {
  NOTIFICATION_CHANNELS,
  notificationCloseSchema,
  notificationRequestSchema,
  type DesktopNotificationStatus,
  type NotificationEventKind,
  type NotificationReply,
  type NotificationRequest,
} from '@core/ipc/notifications'
import type { MetaStore } from '../persistence/stores'
import type { Logger } from '../platform/logger'

const routeSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{16}$/u),
  accountId: z.string().max(128),
  tabId: z.string().max(128).optional(),
  origin: z.string().max(2048),
  createdAt: z.number().finite(),
})
type Route = z.infer<typeof routeSchema>
interface RegisteredPage {
  token: string
  origin: string
  accountId: string
}
interface LiveNotification {
  route: Route
  native: Notification
  contents: WebContents
  token: string
  clientId: string
  tag: string
}

export class NotificationSetupError extends Error {}

export function notificationIdentity(dataRoot: string): { appId: string; clsid: string } {
  const hash = createHash('sha256').update(dataRoot.toLowerCase()).digest('hex')
  return {
    appId: `org.zebrowser.desktop.${hash.slice(0, 16)}`,
    clsid: `{${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}}`,
  }
}

const escapeXml = (text: string) =>
  text.replace(
    /[&<>"']/gu,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character] ?? character,
  )

/** Native notification lifetime and routing belong to the app, not to sleeping web renderers. */
export class AccountNotifications {
  private readonly sessions = new Map<Session, string>()
  private readonly pages = new Map<number, RegisteredPage>()
  private readonly live = new Map<string, LiveNotification>()
  private readonly routes = new Map<string, Route>()
  private readonly activated = new Set<string>()
  private readonly rate = new Map<string, number[]>()
  private readonly shortcut: string
  private readonly identity: ReturnType<typeof notificationIdentity>
  private deliveryErrorShown = false
  private windowsRegistered = false

  constructor(
    private readonly deps: {
      window: BrowserWindow
      preload: string
      dataRoot: string
      meta: MetaStore
      log: Logger
      account: (id: string) => Account | undefined
      canNotify: (contents: WebContents, accountId: string, origin: string) => boolean
      allowsPopups: (accountId: string) => boolean
      tabOf: (contents: WebContents) => string | undefined
      /** Shows the notification's account and tab; returns the window to bring to the front (the main window by default). */
      activate: (accountId: string, tabId?: string) => BrowserWindow | void
      onChange: () => void
      notify: (message: string) => void
    },
  ) {
    this.identity = notificationIdentity(deps.dataRoot)
    this.shortcut = join(
      app.getPath('appData'),
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      `ZE Browser (${this.identity.appId.slice(-16)}).lnk`,
    )
    ipcMain.on(NOTIFICATION_CHANNELS.ready, this.ready)
    ipcMain.handle(NOTIFICATION_CHANNELS.create, this.create)
    ipcMain.handle(NOTIFICATION_CHANNELS.close, this.close)
  }

  async initialize(): Promise<void> {
    this.windowsRegistered = this.readRegistration()
    const stored: unknown = await this.deps.meta.getJson('notificationRoutes')
    const parsed = z
      .array(routeSchema)
      .max(100)
      .safeParse(stored ?? [])
    if (!parsed.success) this.deps.log.warn('invalid saved notification routes were discarded')
    else
      for (const route of parsed.data) {
        if (Date.now() - route.createdAt < 24 * 60 * 60 * 1000 && this.deps.account(route.accountId)) this.routes.set(route.id, route)
      }
    if (process.platform === 'win32') {
      Notification.handleActivation(({ arguments: argument }) => {
        const match = /^ze-notification:([a-f0-9]{16})$/u.exec(argument)
        if (match) this.activate(match[1])
      })
    }
  }

  configure(ses: Session, accountId: string): void {
    this.sessions.set(ses, accountId)
    ses.registerPreloadScript({
      type: 'frame',
      filePath: this.deps.preload,
      matches: ['https://*/*', 'http://*/*'],
    })
  }

  isRegistered(contents: WebContents): boolean {
    return this.pages.get(contents.id)?.origin === originOf(contents.getURL())
  }

  status(): DesktopNotificationStatus {
    return { supported: Notification.isSupported(), windowsRegistered: this.windowsRegistered }
  }

  private readRegistration(): boolean {
    if (process.platform === 'win32' && existsSync(this.shortcut)) {
      try {
        const details = shell.readShortcutLink(this.shortcut)
        return (
          details.target.toLowerCase() === process.execPath.toLowerCase() &&
          details.appUserModelId === this.identity.appId &&
          details.toastActivatorClsid?.toLowerCase() === this.identity.clsid.toLowerCase()
        )
      } catch (error) {
        this.deps.log.warn('the notification shortcut could not be read', error)
      }
    }
    return false
  }

  enableWindows(): void {
    if (process.platform !== 'win32' || !app.isPackaged)
      throw new NotificationSetupError('Use the portable Windows build to enable notifications.')
    mkdirSync(dirname(this.shortcut), { recursive: true })
    if (
      !shell.writeShortcutLink(this.shortcut, {
        target: process.execPath,
        appUserModelId: this.identity.appId,
        toastActivatorClsid: this.identity.clsid,
        description: 'ZE Browser desktop notifications for this portable copy',
      })
    )
      throw new NotificationSetupError('Windows could not create the notification shortcut.')
    this.windowsRegistered = this.readRegistration()
    this.deps.onChange()
  }

  disableWindows(): void {
    rmSync(this.shortcut, { force: true })
    this.windowsRegistered = false
    this.deps.onChange()
  }

  pageGone(id: number): void {
    this.pages.delete(id)
  }

  reconcile(): void {
    let changed = false
    for (const item of this.live.values()) {
      if (!this.deps.account(item.route.accountId) || !this.deps.allowsPopups(item.route.accountId)) {
        this.remove(item)
        changed = true
      }
    }
    for (const [id, route] of this.routes) {
      if (!this.deps.account(route.accountId) || !this.deps.allowsPopups(route.accountId)) {
        this.routes.delete(id)
        this.activated.delete(id)
        changed = true
      }
    }
    if (changed) this.saveRoutes()
  }

  revoke(accountId: string, origin: string): void {
    for (const item of this.live.values()) if (item.route.accountId === accountId && item.route.origin === origin) this.remove(item)
    for (const [id, route] of this.routes) if (route.accountId === accountId && route.origin === origin) this.routes.delete(id)
    this.saveRoutes()
  }

  dispose(): void {
    for (const item of this.live.values()) item.native.close()
    this.live.clear()
    ipcMain.removeListener(NOTIFICATION_CHANNELS.ready, this.ready)
    ipcMain.removeHandler(NOTIFICATION_CHANNELS.create)
    ipcMain.removeHandler(NOTIFICATION_CHANNELS.close)
  }

  private readonly ready = (event: IpcMainEvent) => {
    const accountId = this.sessions.get(event.sender.session)
    const frame = event.senderFrame
    if (!accountId || !frame || frame !== event.sender.mainFrame || !isWebUrl(frame.url)) {
      this.deps.log.warn('refused notification registration from an unregistered context')
      event.returnValue = null
      return
    }
    const registered = { accountId, origin: originOf(frame.url), token: randomUUID() }
    this.pages.set(event.sender.id, registered)
    event.returnValue = registered.token
  }

  private sender(event: IpcMainInvokeEvent, token: string): RegisteredPage | null {
    const registered = this.pages.get(event.sender.id)
    const frame = event.senderFrame
    return registered &&
      frame &&
      frame === event.sender.mainFrame &&
      registered.token === token &&
      registered.origin === originOf(frame.url) &&
      this.sessions.get(event.sender.session) === registered.accountId
      ? registered
      : null
  }

  private readonly create = (event: IpcMainInvokeEvent, value: unknown): NotificationReply => {
    const parsed = notificationRequestSchema.safeParse(value)
    const sender = parsed.success ? this.sender(event, parsed.data.token) : null
    if (!parsed.success || !sender) {
      this.deps.log.warn('refused an invalid website notification')
      return { ok: false, message: 'The notification request is not valid.' }
    }
    const account = this.deps.account(sender.accountId)
    if (!account || !this.deps.canNotify(event.sender, sender.accountId, sender.origin)) {
      return { ok: false, message: 'Notifications are not allowed for this website and account.' }
    }
    if (!Notification.isSupported()) return { ok: false, message: 'Desktop notifications are not supported by Windows.' }
    const now = Date.now()
    const recent = (this.rate.get(account.id) ?? []).filter((time) => now - time < 60_000)
    if (recent.length >= 30 || this.live.size >= 100) {
      this.deps.log.warn('website notification rate limit reached')
      return { ok: false, message: 'Too many notifications. Try again shortly.' }
    }
    recent.push(now)
    this.rate.set(account.id, recent)
    try {
      this.show(event.sender, account, sender, parsed.data)
    } catch (error) {
      this.deps.log.warn('desktop notification could not be created', error)
      return { ok: false, message: 'Windows could not create this notification.' }
    }
    return { ok: true }
  }

  private readonly close = (event: IpcMainInvokeEvent, value: unknown): NotificationReply => {
    const parsed = notificationCloseSchema.safeParse(value)
    if (!parsed.success || !this.sender(event, parsed.data.token)) {
      this.deps.log.warn('refused an invalid notification close request')
      return { ok: false, message: 'The notification close request is not valid.' }
    }
    for (const item of this.live.values()) {
      if (item.contents === event.sender && item.token === parsed.data.token && item.clientId === parsed.data.clientId) this.remove(item)
    }
    return { ok: true }
  }

  private show(contents: WebContents, account: Account, sender: RegisteredPage, request: NotificationRequest): void {
    if (request.tag)
      for (const item of this.live.values()) {
        if (item.route.accountId === account.id && item.route.origin === sender.origin && item.tag === request.tag) this.remove(item)
      }
    const route: Route = {
      id: randomUUID().replaceAll('-', '').slice(0, 16),
      accountId: account.id,
      origin: sender.origin,
      tabId: this.deps.tabOf(contents),
      createdAt: Date.now(),
    }
    const title = `${account.name} - ${request.title}`
    const toastXml = `<toast launch="ze-notification:${route.id}"><visual><binding template="ToastGeneric"><text>${escapeXml(title)}</text><text>${escapeXml(request.body)}</text></binding></visual>${request.silent ? '<audio silent="true"/>' : ''}</toast>`
    const native = new Notification({
      title,
      body: request.body,
      id: route.id,
      silent: request.silent,
      timeoutType: request.requireInteraction ? 'never' : 'default',
      ...(process.platform === 'win32' ? { toastXml } : {}),
      ...(account.avatar.kind === 'image' ? { icon: nativeImage.createFromDataURL(account.avatar.src) } : {}),
    })
    const item: LiveNotification = { route, native, contents, token: sender.token, clientId: request.clientId, tag: request.tag }
    this.routes.set(route.id, route)
    while (this.routes.size > 100) {
      const oldest = this.routes.keys().next().value
      if (oldest === undefined) break
      this.routes.delete(oldest)
      this.activated.delete(oldest)
    }
    this.saveRoutes()
    this.live.set(route.id, item)
    native.on('show', () => this.emit(item, 'show'))
    native.on('click', () => this.activate(route.id))
    native.on('close', () => {
      this.emit(item, 'close')
      this.live.delete(route.id)
    })
    native.on('failed', () => {
      this.emit(item, 'error')
      this.remove(item)
      this.deps.log.warn('Windows could not deliver a desktop notification')
      if (!this.deliveryErrorShown) {
        this.deliveryErrorShown = true
        this.deps.notify(
          'Windows could not show a notification. Enable Windows notifications in Settings > Notifications and check Windows notification settings.',
        )
      }
    })
    native.show()
  }

  private activate(id: string): void {
    const route = this.routes.get(id)
    if (!route || this.activated.has(id) || !this.deps.account(route.accountId) || !this.deps.allowsPopups(route.accountId)) return
    this.activated.add(id)
    const window = this.deps.activate(route.accountId, route.tabId) ?? this.deps.window
    if (!window.isDestroyed()) {
      if (window.isMinimized()) window.restore()
      window.show()
      window.focus()
    }
    const item = this.live.get(id)
    if (item) this.emit(item, 'click')
  }

  private emit(item: LiveNotification, kind: NotificationEventKind): void {
    const registered = this.pages.get(item.contents.id)
    if (!item.contents.isDestroyed() && registered?.token === item.token && registered.origin === item.route.origin) {
      item.contents.send(NOTIFICATION_CHANNELS.event, item.clientId, kind)
    }
  }

  private remove(item: LiveNotification): void {
    this.live.delete(item.route.id)
    this.routes.delete(item.route.id)
    this.activated.delete(item.route.id)
    item.native.close()
  }

  private saveRoutes(): void {
    this.deps.meta.setJson('notificationRoutes', [...this.routes.values()])
  }
}
