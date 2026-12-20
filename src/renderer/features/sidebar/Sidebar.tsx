import { Plus, Search, Settings, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { accountSite } from '@core/domain/sites'
import { IconButton } from '@/features/browser/IconButton'
import { useScrollFade } from '@/features/browser/useScrollFade'
import { ZeLogo } from '@/features/browser/ZeLogo'
import { cn } from '@/lib/utils'
import { useAvatarTexts, useGroupedAccounts } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { AccountRow } from './AccountRow'
import { GroupHeader } from './GroupHeader'

/** Permanent left sidebar: groups and two-line account rows (Option A "Workbench"). */
export function Sidebar({ compact, resizeHandle }: { compact: boolean; resizeHandle: ReactNode }) {
  const grouped = useGroupedAccounts()
  const avatarTexts = useAvatarTexts()
  const { ref: fadeRef, style: fadeStyle } = useScrollFade<HTMLElement>('y')
  const activeAccountId = useWorkspace((state) => state.activeAccountId)

  // The active account is always visible in the list (also after start-up or Alt+↑/↓).
  useEffect(() => {
    if (!activeAccountId) return
    const frame = requestAnimationFrame(() =>
      document
        .querySelector(`[data-testid="account-list"] [data-account-id="${CSS.escape(activeAccountId)}"]`)
        ?.scrollIntoView({ block: 'nearest' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [activeAccountId])
  const filterOpen = useUi((state) => state.filterOpen)
  const { setFilterOpen, setAccountDialog, openSettings } = useUi.getState()
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLocaleLowerCase()

  const visible = useMemo(
    () =>
      grouped
        .map(({ group, accounts }) => ({
          group,
          accounts: query
            ? accounts.filter((account) => `${account.name} ${accountSite(account).name} ${group.name}`.toLocaleLowerCase().includes(query))
            : accounts,
        }))
        .filter(({ accounts }) => !query || accounts.length > 0),
    [grouped, query],
  )

  const closeFilter = () => {
    setFilter('')
    setFilterOpen(false)
  }

  return (
    <aside
      className="relative flex min-h-0 flex-col border-r border-line bg-sidebar"
      style={{ '--avatar-ring': 'var(--sidebar)' } as React.CSSProperties}
    >
      <header className={cn('app-drag flex h-9 shrink-0 items-center gap-2', compact ? 'justify-center px-1' : 'px-3')}>
        <ZeLogo size={18} />
        {!compact && (
          <>
            <span className="text-ui font-semibold">ZE Browser</span>
            <IconButton
              label="Find account"
              shortcut="Ctrl+K"
              size="icon-sm"
              className="app-no-drag ml-auto"
              onClick={() => setFilterOpen(!filterOpen)}
            >
              <Search className="size-3.5" />
            </IconButton>
          </>
        )}
      </header>

      {filterOpen && !compact && (
        <FilterBox value={filter} onChange={setFilter} onClose={closeFilter} firstMatch={visible[0]?.accounts[0]?.id} />
      )}

      <nav
        ref={fadeRef}
        style={fadeStyle}
        aria-label="Accounts"
        data-testid="account-list"
        className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2"
      >
        {visible.map(({ group, accounts }) => (
          <section key={group.id} aria-label={group.name}>
            <GroupHeader group={group} accounts={accounts} compact={compact} />
            {(!group.collapsed || query) &&
              accounts.map((account) => (
                <AccountRow key={account.id} account={account} text={avatarTexts.get(account.id) ?? ''} compact={compact} />
              ))}
            {!group.collapsed && !query && accounts.length === 0 && !compact && (
              <button
                type="button"
                onClick={() => setAccountDialog({ mode: 'create', groupId: group.id })}
                className="ml-6 py-1 text-caption text-fg-subtle hover:text-fg"
              >
                Empty group — add an account
              </button>
            )}
          </section>
        ))}
        {query && visible.length === 0 && <div className="px-2 py-4 text-label text-fg-subtle">No account matches “{filter}”.</div>}
      </nav>

      <footer className={cn('flex h-10 shrink-0 items-center gap-1 border-t border-line px-1.5', compact && 'h-auto flex-col py-1.5')}>
        {compact ? (
          <IconButton label="Add account" tooltipSide="right" onClick={() => setAccountDialog({ mode: 'create' })}>
            <Plus className="size-4" />
          </IconButton>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAccountDialog({ mode: 'create' })}
            className="h-7 flex-1 justify-start gap-2 px-2 text-ui text-fg-muted hover:bg-hover hover:text-fg"
          >
            <Plus className="size-4" /> Add account
          </Button>
        )}
        <IconButton label="Settings" shortcut="Ctrl+," tooltipSide={compact ? 'right' : 'top'} onClick={() => openSettings()}>
          <Settings className="size-4" />
        </IconButton>
      </footer>
      {resizeHandle}
    </aside>
  )
}

function FilterBox({
  value,
  onChange,
  onClose,
  firstMatch,
}: {
  value: string
  onChange: (value: string) => void
  onClose: () => void
  firstMatch?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <div className="px-1.5 pb-1.5">
      <label className="flex h-7 items-center gap-1.5 rounded-md border border-line bg-canvas px-2 text-label focus-within:outline-2 focus-within:outline-ring">
        <Search className="size-3.5 shrink-0 text-fg-subtle" />
        <input
          ref={ref}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose()
            if (event.key === 'Enter' && firstMatch) {
              document.querySelector<HTMLButtonElement>(`button[data-account-id="${firstMatch}"]`)?.click()
              onClose()
            }
          }}
          placeholder="Find account — Enter to open"
          aria-label="Find account"
          className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-subtle"
        />
        <button type="button" aria-label="Close search" onClick={onClose} className="text-fg-subtle hover:text-fg">
          <X className="size-3.5" />
        </button>
      </label>
    </div>
  )
}
