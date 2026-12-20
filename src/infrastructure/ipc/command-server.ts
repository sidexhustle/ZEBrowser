import { ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { IPC_CHANNELS, type CommandReply } from '@core/ipc/channels'
import { commandSchemas, type CommandInput, type CommandName, type CommandResult } from '@core/ipc/contract'
import type { Logger } from '../platform/logger'

/** Who sent a command: the interface of the main window or of a tab window. */
export interface CommandContext {
  sender: WebContents
}

export type CommandHandlers = {
  [C in CommandName]: (input: CommandInput<C>, context: CommandContext) => CommandResult<C> | Promise<CommandResult<C>>
}

export interface CommandServerOptions {
  /** True only for the app's own UI (main frame of the main window or of a tab window, app origin). */
  isTrustedSender: (event: IpcMainInvokeEvent) => boolean
  /** Whether this trusted sender may run this command with this (validated) input. */
  isAllowed: (event: IpcMainInvokeEvent, command: CommandName, input: unknown) => boolean
  handlers: CommandHandlers
  /** Errors whose message is meant for the user (others are logged and reported generically). */
  isUserError: (error: unknown) => error is Error
  log: Logger
}

/**
 * Single entry point for UI commands: rejects other senders, validates every payload against
 * the contract and converts failures into plain-language replies.
 */
export function registerCommandServer(options: CommandServerOptions): void {
  const { handlers, log } = options
  ipcMain.handle(IPC_CHANNELS.command, async (event, name: unknown, payload: unknown): Promise<CommandReply> => {
    if (!options.isTrustedSender(event)) {
      log.warn('rejected a command from an untrusted sender')
      return { ok: false, message: 'Not allowed.' }
    }
    if (typeof name !== 'string' || !Object.hasOwn(commandSchemas, name)) return { ok: false, message: 'Unknown command.' }
    const command = name as CommandName
    const parsed = commandSchemas[command].safeParse(payload ?? {})
    if (!parsed.success) {
      log.warn(
        `rejected invalid input for ${command}: ${parsed.error.issues.map((issue) => `${issue.path.join('.')} (${issue.code})`).join(', ')}`,
      )
      return { ok: false, message: 'Invalid request.' }
    }
    if (!options.isAllowed(event, command, parsed.data)) {
      log.warn(`rejected ${command} from a window that may not send it`)
      return { ok: false, message: 'Not allowed.' }
    }
    try {
      const handler = handlers[command] as (input: unknown, context: CommandContext) => unknown
      return { ok: true, value: await handler(parsed.data, { sender: event.sender }) }
    } catch (error) {
      if (options.isUserError(error)) return { ok: false, message: error.message }
      log.error(`command ${command} failed`, error)
      return { ok: false, message: 'Something went wrong. Details were written to the log file (data/logs).' }
    }
  })
}
