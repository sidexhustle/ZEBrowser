import { useEffect, useMemo } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { BookmarksBar } from '@/features/bookmarks/BookmarksBar'
import { FindBar } from '@/features/browser/FindBar'
import { PromptBar } from '@/features/browser/PromptBar'
import { TabWindowToolbar } from '@/features/browser/TabWindowToolbar'
import { NoticeBar } from '@/features/feedback/Toaster'
import { StatePanel } from '@/features/web-content/StatePanel'
import { DesktopTabContent } from '@/features/web-content/WebContent'
import { bridge } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { PageTargetProvider, usePageTarget, type FixedPageTarget } from '@/state/page-target'
import { useTheme } from '@/state/preferences-store'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { executeTabWindowIntent, useTabWindowShortcuts } from './tab-window-intents'

/**
 * A tab shown in its own window (for example on a second monitor): one toolbar row, the bookmarks
 * bar, the find and question bars of its page, and the page itself. It receives only the state of its own tab.
 */
export function TabWindowApp({ tabId }: { tabId: string }) {
  const ready = useWorkspace((state) => state.ready)
  const accountId = useWorkspace(
    (state) => Object.values(state.sessions).find((session) => session.tabs.some((tab) => tab.id === tabId))?.accountId,
  )
  const theme = useTheme()
  const target = useMemo<FixedPageTarget | null>(() => (accountId ? { accountId, tabId } : null), [accountId, tabId])
  useTabWindowShortcuts(target)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.style.colorScheme = theme
  }, [theme])

  useEffect(() => {
    if (!bridge || !target) return
    // Shortcuts pressed while this window's page has focus, and messages for this window.
    const offIntent = bridge.onIntent((intent) => void executeTabWindowIntent(intent, target))
    const offNotice = bridge.onNotice((notice) => useUi.getState().toast(notice.message, notice.tone))
    const offSnapshot = bridge.onSnapshot((snapshot) => useBrowserState.setState({ snapshot }))
    return () => {
      offIntent()
      offNotice()
      offSnapshot()
    }
  }, [target])

  if (!ready) return <div className="h-full bg-chrome" aria-busy="true" />
  if (!target) {
    return <StatePanel title="This tab was closed" description="Its window closes in a moment." testId="state-tab-closed" />
  }
  return (
    <PageTargetProvider value={target}>
      <TooltipProvider delayDuration={450} skipDelayDuration={150}>
        <TabWindowShell />
      </TooltipProvider>
    </PageTargetProvider>
  )
}

function TabWindowShell() {
  const { account, tab } = usePageTarget()
  const title = tab && account ? `${tab.title} — ${account.name}` : 'ZE Browser'
  useEffect(() => {
    // Taskbar, Alt+Tab and the window title name the page and its account.
    document.title = title
  }, [title])
  if (!account || !tab) return null
  return (
    <div className="flex h-full flex-col" data-testid="tab-window">
      <TabWindowToolbar />
      <BookmarksBar />
      <FindBar />
      <PromptBar />
      <NoticeBar />
      <main className="min-h-0 flex-1 bg-canvas">
        <DesktopTabContent account={account} tab={tab} />
      </main>
    </div>
  )
}
