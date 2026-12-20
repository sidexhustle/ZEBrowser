import { z } from 'zod'

export { NOTIFICATION_CHANNELS } from './notification-channels'

const clientId = z.string().regex(/^[0-9]{1,8}$/u)
const token = z.string().uuid()
export const notificationRequestSchema = z
  .object({
    token,
    clientId,
    title: z.string().max(256),
    body: z.string().max(2048),
    tag: z.string().max(128),
    silent: z.boolean(),
    requireInteraction: z.boolean(),
  })
  .strict()
export const notificationCloseSchema = z.object({ token, clientId }).strict()
export type NotificationRequest = z.infer<typeof notificationRequestSchema>
export type NotificationEventKind = 'show' | 'click' | 'close' | 'error'
export type NotificationReply = { ok: true } | { ok: false; message: string }

export interface NotificationPageApi {
  create(request: Omit<NotificationRequest, 'token'>, listener: (kind: NotificationEventKind) => void): Promise<NotificationReply>
  close(clientId: string): Promise<NotificationReply>
}

export interface DesktopNotificationStatus {
  supported: boolean
  windowsRegistered: boolean
}
