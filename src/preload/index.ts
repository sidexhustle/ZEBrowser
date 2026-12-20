import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC_CHANNELS, type CommandReply } from '@core/ipc/channels'
import type { ZeBridge } from '@core/ipc/contract'

/**
 * The only bridge between the UI and the main process, exposed as `window.ze`. It forwards typed
 * commands and subscriptions; it never exposes Electron or Node.js objects. Websites have no
 * preload script and therefore no access to it.
 */
function subscribe<T>(channel: string) {
  return (listener: (value: T) => void) => {
    const handler = (_event: IpcRendererEvent, value: T) => listener(value)
    ipcRenderer.on(channel, handler)
    return () => {
      ipcRenderer.removeListener(channel, handler)
    }
  }
}

const bridge: ZeBridge = {
  invoke: async (command, payload) => {
    const reply = (await ipcRenderer.invoke(IPC_CHANNELS.command, command, payload)) as CommandReply
    if (!reply.ok) throw new Error(reply.message)
    return reply.value as never
  },
  onState: subscribe(IPC_CHANNELS.state),
  onIntent: subscribe(IPC_CHANNELS.intent),
  onNotice: subscribe(IPC_CHANNELS.notice),
  onSnapshot: subscribe(IPC_CHANNELS.snapshot),
}

contextBridge.exposeInMainWorld('ze', bridge)
