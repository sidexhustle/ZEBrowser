import { useEffect } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AccountDialog } from '@/features/accounts/AccountDialog'
import { ClearDataDialog } from '@/features/accounts/ClearDataDialog'
import { DeleteAccountDialog } from '@/features/accounts/DeleteAccountDialog'
import { BookmarkDialog, DeleteBookmarkDialog } from '@/features/bookmarks/BookmarkDialogs'
import { Toaster } from '@/features/feedback/Toaster'
import { DeleteGroupDialog } from '@/features/groups/DeleteGroupDialog'
import { WelcomeScreen } from '@/features/onboarding/WelcomeScreen'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { bridge } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { useTheme } from '@/state/preferences-store'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { useBookmarkPageIcons } from '@/features/bookmarks/useBookmarkPageIcons'
import { AppShell } from './AppShell'
import { executeIntent } from './intents'
import { useShortcuts } from './useShortcuts'

const MOCK_SLEEP_CHECK_MS = 15_000

export function App() {
  const ready = useWorkspace((state) => state.ready)
  const firstLaunch = useWorkspace((state) => state.firstLaunch)
  const settingsOpen = useUi((state) => state.settingsOpen)
  const theme = useTheme()
  useShortcuts()
  useBookmarkPageIcons()

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.style.colorScheme = theme
  }, [theme])

  useEffect(() => {
    if (bridge) {
      // Shortcuts pressed while a web page has focus, and messages from the main process.
      const offIntent = bridge.onIntent((intent) => void executeIntent(intent))
      const offNotice = bridge.onNotice((notice) => useUi.getState().toast(notice.message, notice.tone))
      const offSnapshot = bridge.onSnapshot((snapshot) => useBrowserState.setState({ snapshot }))
      return () => {
        offIntent()
        offNotice()
        offSnapshot()
      }
    }
    // Mock mode simulates automatic sleeping in the browser (the desktop app does it in the main process).
    const timer = window.setInterval(() => useWorkspace.getState().sleepIdleAccounts(Date.now()), MOCK_SLEEP_CHECK_MS)
    return () => window.clearInterval(timer)
  }, [])

  if (!ready) return <div className="h-full bg-canvas" aria-busy="true" />

  return (
    <TooltipProvider delayDuration={450} skipDelayDuration={150}>
      {firstLaunch ? <WelcomeScreen /> : <AppShell />}
      {settingsOpen && <SettingsPage />}
      <AccountDialog />
      <DeleteAccountDialog />
      <ClearDataDialog />
      <DeleteGroupDialog />
      <BookmarkDialog />
      <DeleteBookmarkDialog />
      <Toaster />
    </TooltipProvider>
  )
}
