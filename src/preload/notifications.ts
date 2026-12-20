/// <reference lib="dom" />
import { contextBridge, ipcRenderer } from 'electron'
import { NOTIFICATION_CHANNELS } from '@core/ipc/notification-channels'
import type { NotificationEventKind, NotificationPageApi, NotificationReply } from '@core/ipc/notifications'

function readReply(value: unknown): NotificationReply {
  if (value && typeof value === 'object' && 'ok' in value) {
    if (value.ok === true) return { ok: true }
    if (value.ok === false && 'message' in value && typeof value.message === 'string') return { ok: false, message: value.message }
  }
  throw new Error('Invalid notification response.')
}

const token: unknown = ipcRenderer.sendSync(NOTIFICATION_CHANNELS.ready)
if (typeof token === 'string') {
  const listeners = new Map<string, (kind: NotificationEventKind) => void>()
  ipcRenderer.on(NOTIFICATION_CHANNELS.event, (_event, clientId: string, kind: NotificationEventKind) => {
    const listener = listeners.get(clientId)
    if (listener) listener(kind)
    if (kind === 'close' || kind === 'error') listeners.delete(clientId)
  })
  const api: NotificationPageApi = {
    create: async (request, listener) => {
      listeners.set(request.clientId, listener)
      const reply = readReply(await ipcRenderer.invoke(NOTIFICATION_CHANNELS.create, { ...request, token }))
      if (!reply.ok) listeners.delete(request.clientId)
      return reply
    },
    close: (clientId) => ipcRenderer.invoke(NOTIFICATION_CHANNELS.close, { clientId, token }).then(readReply),
  }

  // Serialized into the page's world: keep the implementation self-contained and the API closed over.
  contextBridge.executeInMainWorld({
    func: (bridge: NotificationPageApi) => {
      const NativeNotification = globalThis.Notification
      let nextId = 0
      class AccountNotification extends EventTarget {
        readonly title: string
        readonly body: string
        readonly tag: string
        readonly data: unknown
        readonly icon: string
        readonly badge: string
        readonly lang: string
        readonly dir: NotificationDirection
        readonly silent: boolean
        readonly requireInteraction: boolean
        private readonly clientId = String(++nextId)
        onshow: ((event: Event) => void) | null = null
        onclick: ((event: Event) => void) | null = null
        onclose: ((event: Event) => void) | null = null
        onerror: ((event: Event) => void) | null = null

        static get permission() {
          return NativeNotification.permission
        }
        static requestPermission(callback?: NotificationPermissionCallback) {
          return NativeNotification.requestPermission(callback)
        }

        constructor(title: string, options: NotificationOptions = {}) {
          super()
          this.title = String(title)
          this.body = String(options.body ?? '')
          this.tag = String(options.tag ?? '')
          this.data = options.data
          this.icon = String(options.icon ?? '')
          this.badge = String(options.badge ?? '')
          this.lang = String(options.lang ?? '')
          this.dir = options.dir ?? 'auto'
          this.silent = Boolean(options.silent)
          this.requireInteraction = Boolean(options.requireInteraction)
          void bridge
            .create(
              {
                clientId: this.clientId,
                title: this.title,
                body: this.body,
                tag: this.tag,
                silent: this.silent,
                requireInteraction: this.requireInteraction,
              },
              (kind) => this.emit(kind),
            )
            .then(
              (reply) => {
                if (!reply.ok) this.emit('error')
              },
              () => this.emit('error'),
            )
        }

        close() {
          void bridge.close(this.clientId).then(
            (reply) => {
              if (!reply.ok) this.emit('error')
            },
            () => this.emit('error'),
          )
        }

        private emit(kind: NotificationEventKind) {
          const event = new Event(kind)
          this.dispatchEvent(event)
          const handler = this[`on${kind}`]
          if (handler) handler.call(this, event)
        }
      }
      Object.defineProperty(globalThis, 'Notification', { value: AccountNotification, configurable: true, writable: true })
    },
    args: [api],
  })
}
