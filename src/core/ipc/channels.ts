/** IPC channel names (kept free of dependencies so the preload script stays tiny). */
export const IPC_CHANNELS = {
  command: 'ze:command',
  state: 'ze:state',
  intent: 'ze:intent',
  notice: 'ze:notice',
  snapshot: 'ze:snapshot',
} as const

/** Reply envelope of `IPC_CHANNELS.command`: errors carry a message meant for the user. */
export type CommandReply = { ok: true; value: unknown } | { ok: false; message: string }
