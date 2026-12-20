/** Separate from the privileged UI bridge; small enough to load in every remote page. */
export const NOTIFICATION_CHANNELS = {
  ready: 'ze:notification-ready',
  create: 'ze:notification-create',
  close: 'ze:notification-close',
  event: 'ze:notification-event',
} as const
