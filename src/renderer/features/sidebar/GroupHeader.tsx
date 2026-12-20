import { ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import type { Account, AccountGroup } from '@core/domain/types'
import { UnreadBadge } from '@/features/accounts/Indicators'
import { useGroupSummary } from '@/features/accounts/useAccountItem'
import { WithTooltip } from '@/features/browser/IconButton'
import { cn } from '@/lib/utils'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'

export function GroupHeader({ group, accounts, compact }: { group: AccountGroup; accounts: Account[]; compact: boolean }) {
  const { toggleGroup, renameGroup } = useWorkspace.getState()
  const { setAccountDialog, setDeleteGroup } = useUi.getState()
  const summary = useGroupSummary(accounts)
  const [renaming, setRenaming] = useState(false)

  if (renaming && !compact) {
    return (
      <input
        autoFocus
        defaultValue={group.name}
        aria-label="Group name"
        onFocus={(event) => event.currentTarget.select()}
        onBlur={(event) => {
          renameGroup(group.id, event.currentTarget.value)
          setRenaming(false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') setRenaming(false)
        }}
        className="mt-2 h-7 w-full rounded-md border border-ring bg-canvas px-2 text-label font-semibold text-fg outline-none"
      />
    )
  }

  const header = compact ? (
    <WithTooltip label={`${group.name} (${accounts.length}) — click to ${group.collapsed ? 'expand' : 'collapse'}`}>
      <button
        type="button"
        aria-expanded={!group.collapsed}
        aria-label={`${group.name}, ${accounts.length} accounts`}
        onClick={() => toggleGroup(group.id)}
        className="mx-auto mt-2 mb-1 flex h-4 w-8 items-center justify-center rounded-sm text-fg-subtle hover:bg-hover"
      >
        <span className="h-px w-5 bg-line-strong" />
      </button>
    </WithTooltip>
  ) : (
    <button
      type="button"
      aria-expanded={!group.collapsed}
      onClick={() => toggleGroup(group.id)}
      onDoubleClick={() => setRenaming(true)}
      data-testid={`group-${group.id}`}
      className="group mt-2 flex h-7 w-full items-center gap-1.5 rounded-md px-1.5 text-left text-fg-muted hover:bg-hover hover:text-fg"
    >
      <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', group.collapsed && '-rotate-90')} />
      <span className="min-w-0 truncate text-label font-semibold">{group.name}</span>
      <span className="text-caption text-fg-subtle tabular-nums">{accounts.length}</span>
      {group.collapsed && <UnreadBadge count={summary.unread} activity={summary.activity} className="ml-auto" />}
    </button>
  )

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{header}</ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onSelect={() => setAccountDialog({ mode: 'create', groupId: group.id })}>
          <Plus /> Add account to this group…
        </ContextMenuItem>
        <ContextMenuItem disabled={compact} onSelect={() => setRenaming(true)}>
          <Pencil /> Rename group
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => toggleGroup(group.id)}>{group.collapsed ? 'Expand' : 'Collapse'}</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive" onSelect={() => setDeleteGroup(group.id)}>
          <Trash2 /> Delete group…
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
