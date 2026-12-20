import {
  AppWindow,
  ArrowLeftToLine,
  ArrowRightToLine,
  Bell,
  ChevronDown,
  History,
  LoaderCircle,
  Moon,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings,
  SquareArrowOutDownLeft,
  SquareArrowOutUpRight,
  TriangleAlert,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { accountSite } from '@core/domain/sites'
import type { BrowserTab } from '@core/domain/types'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { SiteIcon } from '@/features/accounts/SiteIcon'
import { useActiveAccountTabs } from '@/features/accounts/useAccountItem'
import { bridge, isDesktop, isMockMode } from '@/platform/bridge'
import { useAvatarTexts, useSession } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { AdblockButton, AddressField, NavButtons } from './BrowserControls'
import { DownloadsButton, LoginButton, ZoomButton } from './DesktopToolbarItems'
import { openFindBar } from './FindBar'
import { IconButton } from './IconButton'
import { TabItem } from './TabItem'
import { TabScroller } from './TabScroller'
import { tabWindowAction } from './tab-window-actions'
import { WindowControls } from './WindowControls'

/** Space kept free for the minimise/maximise/close buttons Windows draws in the desktop app. */
export function CaptionButtonSpace() {
  return (
    <div className="shrink-0 self-stretch" style={{ width: 'calc(100vw - env(titlebar-area-width, calc(100vw - 138px)))' }} aria-hidden />
  )
}

export function TabStrip({ captionArea }: { captionArea: 'native' | 'placeholder' | 'none' }) {
  const { account, tabs, activeTabId, select, close, open } = useActiveAccountTabs()
  const site = account ? accountSite(account) : undefined
  return (
    // The empty part of this row moves the window (it is the title bar in the desktop app).
    <div className="app-drag flex h-9 shrink-0 items-end bg-chrome pl-1.5" data-testid="tab-strip">
      <TabScroller label={account ? `Tabs of ${account.name}` : 'Tabs'} className="app-no-drag flex flex-[0_1_auto] items-end gap-px">
        {site &&
          tabs.map((tab) => {
            const active = tab.id === activeTabId
            const item = (
              <TabItem
                key={tab.id}
                tab={tab}
                active={active}
                marker={
                  tab.detached ? (
                    <AppWindow
                      role="img"
                      aria-label="In its own window"
                      className="size-3.5 shrink-0 text-fg-muted"
                      data-testid="tab-in-window"
                    />
                  ) : null
                }
                favicon={
                  tab.state === 'loading' ? (
                    <LoaderCircle className="size-3.5 shrink-0 animate-spin text-fg-muted" />
                  ) : tab.state === 'ready' ? (
                    tab.favicon ? (
                      <img src={tab.favicon} alt="" className="size-3.5 shrink-0 object-contain" draggable={false} />
                    ) : (
                      <SiteIcon site={site} size={14} />
                    )
                  ) : (
                    <TriangleAlert className="size-3.5 shrink-0 text-unread" />
                  )
                }
                onSelect={() => select(tab.id)}
                onClose={() => close(tab.id)}
                closeMode="active-or-hover"
                className={cn(
                  'h-[30px] max-w-[var(--tab-max-w)] min-w-[var(--tab-min-w)] flex-[1_1_200px] gap-1 rounded-t-md pr-1 pl-2.5 text-label',
                  active ? 'bg-toolbar text-fg' : 'text-fg-muted hover:bg-hover hover:text-fg',
                )}
              />
            )
            if (!isDesktop || !account) return item
            return (
              <ContextMenu key={tab.id}>
                <ContextMenuTrigger asChild>{item}</ContextMenuTrigger>
                <TabMenu accountId={account.id} tab={tab} onClose={() => close(tab.id)} />
              </ContextMenu>
            )
          })}
      </TabScroller>
      <IconButton
        label="New tab"
        shortcut="Ctrl+T"
        size="icon-sm"
        className="app-no-drag mb-[5px] ml-1 shrink-0"
        onClick={open}
        disabled={!account}
      >
        <Plus className="size-4" />
      </IconButton>
      {tabs.length > 1 && <TabListMenu />}
      <div className="min-w-6 flex-1 self-stretch" />
      {captionArea === 'native' ? <CaptionButtonSpace /> : <WindowControls height={36} visible={captionArea === 'placeholder'} />}
    </div>
  )
}

/** Right-click on a tab (desktop app): its own window, and closing it or the tabs on one side. */
function TabMenu({ accountId, tab, onClose }: { accountId: string; tab: BrowserTab; onClose: () => void }) {
  const tabs = useSession(accountId)?.tabs ?? []
  const index = tabs.findIndex((item) => item.id === tab.id)
  const count = tabs.length
  const closeSide = async (side: 'left' | 'right') => {
    try {
      await bridge?.invoke('tab:closeSide', { accountId, tabId: tab.id, side })
    } catch (error) {
      useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
    }
  }
  return (
    <ContextMenuContent className="w-60">
      {tab.detached ? (
        <>
          <ContextMenuItem onSelect={() => tabWindowAction('tab:focusWindow', accountId, tab.id)}>
            <AppWindow /> Show its window
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => tabWindowAction('tab:returnToMainWindow', accountId, tab.id)}>
            <SquareArrowOutDownLeft /> Move back to this window
          </ContextMenuItem>
        </>
      ) : (
        <ContextMenuItem disabled={tab.state === 'invalid-url'} onSelect={() => tabWindowAction('tab:openWindow', accountId, tab.id)}>
          <SquareArrowOutUpRight /> Move to new window
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={onClose}>
        <X /> Close tab
      </ContextMenuItem>
      <ContextMenuItem disabled={index <= 0} onSelect={() => void closeSide('left')}>
        <ArrowLeftToLine /> Close tabs to the left
      </ContextMenuItem>
      <ContextMenuItem disabled={index < 0 || index >= count - 1} onSelect={() => void closeSide('right')}>
        <ArrowRightToLine /> Close tabs to the right
      </ContextMenuItem>
    </ContextMenuContent>
  )
}

/** Lists all tabs of the account — useful when they overflow the strip. */
function TabListMenu() {
  const { tabs, activeTabId, select } = useActiveAccountTabs()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`All tabs (${tabs.length})`}
          title={`All tabs (${tabs.length})`}
          className="app-no-drag mb-[5px] flex h-6 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-caption text-fg-muted hover:bg-hover hover:text-fg"
        >
          {tabs.length}
          <ChevronDown className="size-3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-96 w-72">
        {tabs.map((tab) => (
          <DropdownMenuItem key={tab.id} onSelect={() => select(tab.id)} className={cn(tab.id === activeTabId && 'font-semibold')}>
            <span className="truncate">{tab.title}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Toolbar() {
  const { account } = useActiveAccountTabs()
  const avatarTexts = useAvatarTexts()
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line bg-toolbar px-1.5">
      <NavButtons />
      <AddressField className="mx-1 h-7 flex-1 rounded-md bg-chrome" />
      {isDesktop && <LoginButton />}
      {isDesktop && <ZoomButton />}
      {isDesktop && <DownloadsButton />}
      <AdblockButton />
      {account && (
        <div
          className="ml-1 flex h-7 max-w-52 min-w-0 items-center gap-2 rounded-md border border-line px-2"
          title={`Current account: ${accountSite(account).name} · ${account.name}`}
          data-testid="active-account-chip"
        >
          <AccountAvatar account={account} text={avatarTexts.get(account.id) ?? ''} size={18} siteBadge={false} />
          <span className="truncate text-label font-medium">{account.name}</span>
          <span className="truncate text-caption text-fg-subtle">{accountSite(account).name}</span>
        </div>
      )}
      <BrowserMenu />
    </div>
  )
}

function BrowserMenu() {
  const { account, session, activeTabId } = useActiveAccountTabs()
  const activeTab = session?.tabs.find((tab) => tab.id === activeTabId)
  // The selected tab is in its own window: page actions belong to that window.
  const pageHere = Boolean(activeTab) && !activeTab?.detached
  const { reopenClosedTab, simulatePageState, simulateNotification } = useWorkspace.getState()
  const { openSettings, setAccountDialog } = useUi.getState()
  const zoom = (action: 'in' | 'out' | 'reset') => void bridge?.invoke('zoom:change', { action })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label="More actions" data-testid="browser-menu">
          <MoreHorizontal className="size-4" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem disabled={!account || !session?.closedTabs.length} onSelect={() => account && reopenClosedTab(account.id)}>
          <History /> Reopen closed tab
          <DropdownMenuShortcut>Ctrl+Shift+T</DropdownMenuShortcut>
        </DropdownMenuItem>
        {isDesktop &&
          (activeTab?.detached && account ? (
            <DropdownMenuItem onSelect={() => tabWindowAction('tab:focusWindow', account.id, activeTab.id)}>
              <AppWindow /> Show this tab’s window
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              disabled={!account || !activeTab || activeTab.state === 'invalid-url' || session?.sleeping}
              onSelect={() => account && activeTab && tabWindowAction('tab:openWindow', account.id, activeTab.id)}
            >
              <SquareArrowOutUpRight /> Move tab to new window
            </DropdownMenuItem>
          ))}
        {isDesktop && (
          <>
            <DropdownMenuItem disabled={!pageHere} onSelect={() => openFindBar()}>
              <Search /> Find in page…
              <DropdownMenuShortcut>Ctrl+F</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!pageHere} onSelect={(event) => (event.preventDefault(), zoom('in'))}>
              <ZoomIn /> Zoom in
              <DropdownMenuShortcut>Ctrl++</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!pageHere} onSelect={(event) => (event.preventDefault(), zoom('out'))}>
              <ZoomOut /> Zoom out
              <DropdownMenuShortcut>Ctrl+−</DropdownMenuShortcut>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem disabled={!account} onSelect={() => account && setAccountDialog({ mode: 'edit', accountId: account.id })}>
          <Pencil /> Edit this account…
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => useWorkspace.getState().sleepAllBackground()}>
          <Moon /> Put background accounts to sleep
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openSettings()}>
          <Settings /> Settings
          <DropdownMenuShortcut>Ctrl+,</DropdownMenuShortcut>
        </DropdownMenuItem>
        {isMockMode && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-caption text-fg-subtle">Prototype simulations</DropdownMenuLabel>
            <DropdownMenuItem
              disabled={!account || !activeTabId}
              onSelect={() => account && activeTabId && simulatePageState(account.id, activeTabId, 'unavailable')}
            >
              <Zap /> Website unavailable
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!account || !activeTabId}
              onSelect={() => account && activeTabId && simulatePageState(account.id, activeTabId, 'crashed')}
            >
              <TriangleAlert /> Page crash
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!account || !activeTabId}
              onSelect={() => account && activeTabId && simulatePageState(account.id, activeTabId, 'loading')}
            >
              <LoaderCircle /> Endless loading
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={simulateNotification}>
              <Bell /> New notification in another account
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
