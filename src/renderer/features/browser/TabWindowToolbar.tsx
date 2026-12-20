import { SquareArrowOutDownLeft } from 'lucide-react'
import { accountSite } from '@core/domain/sites'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { usePageTarget } from '@/state/page-target'
import { useAvatarTexts } from '@/state/selectors'
import { AddressField, NavButtons } from './BrowserControls'
import { LoginButton, ZoomButton } from './DesktopToolbarItems'
import { IconButton } from './IconButton'
import { tabWindowAction } from './tab-window-actions'
import { CaptionButtonSpace } from './TopArea'

/**
 * The single row of a tab window: its account (always visible, so the window is identifiable),
 * navigation, address, saved passwords, zoom and Move back. The row is the window's title bar:
 * its empty parts and the account move the window; Windows draws the caption buttons at its end.
 */
export function TabWindowToolbar() {
  const { account, tab } = usePageTarget()
  const avatarTexts = useAvatarTexts()
  if (!account || !tab) return null
  const site = accountSite(account)
  return (
    <div className="app-drag flex h-10 shrink-0 items-center gap-1 border-b border-line bg-chrome pl-1.5" data-testid="tab-window-toolbar">
      <div
        className="flex max-w-52 min-w-0 shrink items-center gap-2 px-1"
        title={`${site.name} · ${account.name}`}
        data-testid="tab-window-account"
      >
        <AccountAvatar account={account} text={avatarTexts.get(account.id) ?? ''} size={22} />
        <span className="hidden min-w-0 flex-col leading-tight sm:flex">
          <span className="truncate text-label font-medium">{account.name}</span>
          <span className="truncate text-caption text-fg-subtle">{site.name}</span>
        </span>
      </div>
      <NavButtons className="app-no-drag" />
      <AddressField className="app-no-drag mx-1 h-7 min-w-24 flex-1 rounded-md bg-toolbar" />
      <div className="app-no-drag flex shrink-0 items-center gap-0.5">
        <LoginButton />
        <ZoomButton />
        <IconButton
          label="Move back to main window"
          data-testid="move-back"
          onClick={() => tabWindowAction('tab:returnToMainWindow', account.id, tab.id)}
        >
          <SquareArrowOutDownLeft className="size-4" />
        </IconButton>
      </div>
      <div className="min-w-4 self-stretch" />
      <CaptionButtonSpace />
    </div>
  )
}
