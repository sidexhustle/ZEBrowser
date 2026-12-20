import { AppWindow, CloudOff, FileWarning, LoaderCircle, Moon, Plus, RotateCw, SquareArrowOutDownLeft, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Account, BrowserTab } from '@core/domain/types'
import { useActiveAccount, useActiveTab, useSession } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { NativeViewHost } from './NativeViewHost'
import { StatePanel } from './StatePanel'
import { tabWindowAction } from '@/features/browser/tab-window-actions'

const MockTabContent = __ZE_DESKTOP__ ? null : (await import('./MockTabContent')).MockTabContent

/** Content area: the active tab of the active account (the real page, or a simulated one in mock mode). */
export function WebContent() {
  const account = useActiveAccount()
  const session = useSession(account?.id)
  const tab = useActiveTab(session)
  const { openTab } = useWorkspace.getState()

  if (!account) {
    return (
      <StatePanel
        icon={<UserPlus className="size-8" />}
        title="No accounts yet"
        description="Add an account to open a website with its own separate login."
        action={<Button onClick={() => useUi.getState().setAccountDialog({ mode: 'create' })}>Add account</Button>}
      />
    )
  }
  if (session?.waking) {
    return (
      <StatePanel
        icon={<LoaderCircle className="size-8 animate-spin" />}
        title={`Waking up ${account.name}…`}
        description="This account was asleep to save memory. Its tabs are being restored; you stay signed in."
        testId="state-waking"
      />
    )
  }
  if (session?.sleeping) {
    return <StatePanel icon={<Moon className="size-8" />} title={`${account.name} is asleep`} description="Select it to wake it up." />
  }
  if (!tab) {
    return (
      <StatePanel
        title={`No open tabs in ${account.name}`}
        description="The account stays signed in. Open its home page or a new tab."
        action={
          <Button onClick={() => openTab(account.id)}>
            <Plus /> Open home page
          </Button>
        }
        testId="state-no-tabs"
      />
    )
  }
  if (MockTabContent) return <MockTabContent key={tab.id} account={account} tab={tab} />
  if (tab.detached) return <TabInItsOwnWindow account={account} tab={tab} />
  return <DesktopTabContent account={account} tab={tab} />
}

/** Main window: the selected tab is shown in its own window (for example on another monitor). */
function TabInItsOwnWindow({ account, tab }: { account: Account; tab: BrowserTab }) {
  return (
    <StatePanel
      icon={<AppWindow className="size-8" />}
      title="This tab is in its own window"
      description={`“${tab.title}” stays signed in to ${account.name}. Use it in its window, or move it back here.`}
      action={
        <div className="flex gap-2">
          <Button onClick={() => tabWindowAction('tab:focusWindow', account.id, tab.id)}>
            <AppWindow /> Show window
          </Button>
          <Button variant="secondary" onClick={() => tabWindowAction('tab:returnToMainWindow', account.id, tab.id)}>
            <SquareArrowOutDownLeft /> Move back here
          </Button>
        </div>
      }
      testId="state-in-own-window"
    />
  )
}

/** Desktop app: the real page (drawn by the main process), or a plain-language problem page. */
export function DesktopTabContent({ account, tab }: { account: Account; tab: BrowserTab }) {
  const { reload, goHome } = useWorkspace.getState()
  if (tab.state === 'invalid-url') {
    return (
      <StatePanel
        icon={<FileWarning className="size-8" />}
        title="This address is not valid"
        description={`“${tab.url}” is not a web address. Check the spelling, or enter an address like example.com.`}
        testId="state-invalid-url"
      />
    )
  }
  if (tab.state === 'unavailable') {
    return (
      <StatePanel
        icon={<CloudOff className="size-8" />}
        title="This website can’t be reached"
        description={tab.error ?? `${tab.url} did not respond. Check your connection or try again later.`}
        action={
          <Button variant="secondary" onClick={() => reload(account.id, tab.id)}>
            <RotateCw /> Try again
          </Button>
        }
        testId="state-unavailable"
      />
    )
  }
  if (tab.state === 'crashed') {
    return (
      <StatePanel
        icon={<FileWarning className="size-8" />}
        title="This page stopped working"
        description="The page crashed. Other tabs and accounts are not affected, and you are still signed in."
        action={
          <div className="flex gap-2">
            <Button onClick={() => reload(account.id, tab.id)}>
              <RotateCw /> Reload page
            </Button>
            <Button variant="secondary" onClick={() => goHome(account.id, tab.id)}>
              Go to home page
            </Button>
          </div>
        }
        testId="state-crashed"
      />
    )
  }
  return <NativeViewHost tabId={tab.id} />
}
