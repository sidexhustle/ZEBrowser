import { bridge } from '@/platform/bridge'
import { useUi } from '@/state/ui-store'

type TabWindowCommand = 'tab:openWindow' | 'tab:returnToMainWindow' | 'tab:focusWindow'

/** Desktop app: moves a tab into its own window, brings that window to the front, or moves the tab back. */
export function tabWindowAction(command: TabWindowCommand, accountId: string, tabId: string): void {
  bridge?.invoke(command, { accountId, tabId }).catch((error: unknown) => {
    useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
  })
}
