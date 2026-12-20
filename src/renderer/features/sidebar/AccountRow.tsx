import { BellOff, Copy, Eraser, FolderInput, Moon, Pencil, Trash2 } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { pluralize } from '@core/domain/identity'
import type { Account } from '@core/domain/types'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { AccountName } from '@/features/accounts/AccountName'
import { AudioIndicator, SleepIndicator, UnreadBadge } from '@/features/accounts/Indicators'
import { useAccountItem } from '@/features/accounts/useAccountItem'
import { WithTooltip } from '@/features/browser/IconButton'
import { cn } from '@/lib/utils'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'

/** Two-line account row: one click switches; right-click opens account actions. */
export function AccountRow({ account, text, compact }: { account: Account; text: string; compact: boolean }) {
  const { site, active, indicators, label, buttonProps } = useAccountItem(account)
  const tabs = pluralize(indicators.tabCount, 'tab')
  const status = indicators.waking
    ? 'Waking up…'
    : indicators.sleeping
      ? `Sleeping · ${tabs}`
      : indicators.audio === 'playing'
        ? `Playing audio · ${tabs}`
        : `${site.name} · ${tabs}`

  const row = (
    <button
      {...buttonProps}
      className={cn(
        'relative mt-px flex h-10 w-full items-center gap-2.5 rounded-md text-left',
        compact ? 'justify-center px-0' : 'px-2',
        active ? 'bg-selected' : 'hover:bg-hover',
      )}
    >
      {active && (
        <span
          aria-hidden
          className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full"
          style={{ background: `var(--acc-${account.color})` }}
        />
      )}
      <span className="relative">
        <AccountAvatar account={account} text={text} size={28} sleeping={indicators.sleeping} />
        {compact && (indicators.unread > 0 || indicators.activity) && (
          <UnreadBadge
            count={indicators.unread}
            activity={indicators.activity}
            className="absolute -top-1 -right-1.5 shadow-[0_0_0_2px_var(--sidebar)]"
          />
        )}
      </span>
      {!compact && (
        <>
          <span className="min-w-0 flex-1">
            <AccountName
              name={account.name}
              className={cn('text-ui font-medium', indicators.sleeping ? 'text-fg-muted' : 'text-fg', active && 'font-semibold')}
            />
            <span className="flex items-center gap-1 truncate text-caption text-fg-subtle">
              {indicators.sleeping && !indicators.waking && <SleepIndicator size={11} />}
              {status}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            <AudioIndicator audio={indicators.audio} />
            {account.notifications === 'off' && <BellOff aria-label="Notifications off" className="size-3.5 text-fg-subtle" />}
            <UnreadBadge count={indicators.unread} activity={indicators.activity} />
          </span>
        </>
      )}
    </button>
  )

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{compact ? <WithTooltip label={label}>{row}</WithTooltip> : row}</ContextMenuTrigger>
      <AccountMenu
        account={account}
        active={active}
        sleeping={indicators.sleeping}
        hasUnread={indicators.unread > 0 || indicators.activity}
      />
    </ContextMenu>
  )
}

function AccountMenu({
  account,
  active,
  sleeping,
  hasUnread,
}: {
  account: Account
  active: boolean
  sleeping: boolean
  hasUnread: boolean
}) {
  const groups = useWorkspace((state) => state.groups)
  const { sleepAccount, markRead, updateAccount, moveAccountToGroup, duplicateAccount } = useWorkspace.getState()
  const { setAccountDialog, setDeleteAccount, setClearDataAccount } = useUi.getState()
  return (
    <ContextMenuContent className="w-56">
      <ContextMenuItem onSelect={() => setAccountDialog({ mode: 'edit', accountId: account.id })}>
        <Pencil /> Edit account…
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => duplicateAccount(account.id)}>
        <Copy /> Duplicate account
      </ContextMenuItem>
      <ContextMenuItem disabled={!hasUnread} onSelect={() => markRead(account.id)}>
        Mark as read
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={active || sleeping || account.neverSleep} onSelect={() => sleepAccount(account.id)}>
        <Moon /> Sleep now
      </ContextMenuItem>
      <ContextMenuCheckboxItem
        checked={account.neverSleep}
        onCheckedChange={(checked) => updateAccount(account.id, { neverSleep: checked === true })}
      >
        Never sleep
      </ContextMenuCheckboxItem>
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <FolderInput /> Move to group
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="w-48">
          {groups.map((group) => (
            <ContextMenuItem
              key={group.id}
              disabled={group.id === account.groupId}
              onSelect={() => moveAccountToGroup(account.id, group.id)}
            >
              <span className="truncate">{group.name}</span>
            </ContextMenuItem>
          ))}
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={() => setClearDataAccount(account.id)}>
        <Eraser /> Clear website data…
      </ContextMenuItem>
      <ContextMenuItem variant="destructive" onSelect={() => setDeleteAccount(account.id)}>
        <Trash2 /> Delete account…
      </ContextMenuItem>
    </ContextMenuContent>
  )
}
