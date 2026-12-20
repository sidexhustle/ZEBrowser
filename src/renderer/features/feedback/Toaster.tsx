import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { isDesktop } from '@/platform/bridge'
import { useUi, type Toast } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'

function ToastIcon({ tone }: { tone: Toast['tone'] }) {
  const Icon = tone === 'success' ? CircleCheck : tone === 'error' ? CircleAlert : Info
  return <Icon className={cn('size-4 shrink-0', tone === 'success' ? 'text-audio' : tone === 'error' ? 'text-unread' : 'text-primary')} />
}

/** True while a web page may be visible (desktop app): messages then appear as a bar above the page. */
function usePageVisible(): boolean {
  const settingsOpen = useUi((state) => state.settingsOpen)
  const firstLaunch = useWorkspace((state) => state.firstLaunch)
  return isDesktop && !settingsOpen && !firstLaunch
}

/** Small, non-blocking confirmations in the bottom-right corner. */
export function Toaster() {
  const toasts = useUi((state) => state.toasts)
  const dismiss = useUi((state) => state.dismissToast)
  const pageVisible = usePageVisible()
  if (pageVisible) return null
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex flex-col gap-2" aria-live="polite" role="status">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex max-w-sm items-center gap-2 rounded-lg border border-line-strong bg-popover px-3 py-2 text-ui shadow-lg"
        >
          <ToastIcon tone={toast.tone} />
          <span className="min-w-0 flex-1">{toast.message}</span>
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(toast.id)} className="text-fg-subtle hover:text-fg">
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}

/**
 * Desktop app: the same messages as slim bars above the page. Web pages are drawn on top of the
 * app's own UI, so a floating message would be hidden behind them.
 */
export function NoticeBar() {
  const toasts = useUi((state) => state.toasts)
  const dismiss = useUi((state) => state.dismissToast)
  const pageVisible = usePageVisible()
  if (!pageVisible || toasts.length === 0) return null
  return (
    <div className="flex shrink-0 flex-col border-b border-line bg-toolbar" aria-live="polite" role="status" data-testid="notice-bar">
      {toasts.slice(-3).map((toast) => (
        <div key={toast.id} className="flex h-8 items-center gap-2 px-3 text-ui">
          <ToastIcon tone={toast.tone} />
          <span className="min-w-0 flex-1 truncate">{toast.message}</span>
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(toast.id)} className="text-fg-subtle hover:text-fg">
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
