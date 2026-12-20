import {
  ArrowLeft,
  ArrowRight,
  House,
  LockKeyhole,
  LockKeyholeOpen,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  TriangleAlert,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BookmarkStar } from '@/features/bookmarks/BookmarkStar'
import { cn } from '@/lib/utils'
import { isMockMode } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { useFixedPageTarget, usePageTarget } from '@/state/page-target'
import { useWorkspace } from '@/state/workspace-store'
import { IconButton } from './IconButton'

export const FOCUS_ADDRESS_EVENT = 'ze:focus-address'

function activeTabIdNow(): string | null {
  const state = useWorkspace.getState()
  const active = state.activeAccountId
  return active ? (state.sessions[active]?.activeTabId ?? null) : null
}

/** Back, Forward, Reload/Stop and Home for the page of this window (disabled while it is in another window). */
export function NavButtons({ className }: { className?: string }) {
  const { account, session, tab, elsewhere } = usePageTarget()
  const { goBack, goForward, reload, stop, goHome } = useWorkspace.getState()
  const disabled = !account || !tab || session?.sleeping || elsewhere
  const canGoBack = !disabled && Boolean(tab?.canGoBack)
  const canGoForward = !disabled && Boolean(tab?.canGoForward)
  const loading = tab?.state === 'loading'
  return (
    <div className={cn('flex shrink-0 items-center gap-0.5', className)}>
      <IconButton label="Back" shortcut="Alt+←" disabled={!canGoBack} onClick={() => account && tab && goBack(account.id, tab.id)}>
        <ArrowLeft className="size-4" />
      </IconButton>
      <IconButton label="Forward" shortcut="Alt+→" disabled={!canGoForward} onClick={() => account && tab && goForward(account.id, tab.id)}>
        <ArrowRight className="size-4" />
      </IconButton>
      {loading ? (
        <IconButton
          label="Stop loading"
          shortcut="Esc"
          disabled={Boolean(disabled)}
          onClick={() => account && tab && stop(account.id, tab.id)}
        >
          <X className="size-4" />
        </IconButton>
      ) : (
        <IconButton label="Reload" shortcut="F5" disabled={Boolean(disabled)} onClick={() => account && tab && reload(account.id, tab.id)}>
          <RotateCw className="size-4" />
        </IconButton>
      )}
      <IconButton
        label="Home page of this account"
        shortcut="Alt+Home"
        disabled={Boolean(disabled)}
        onClick={() => account && tab && goHome(account.id, tab.id)}
      >
        <House className="size-4" />
      </IconButton>
    </div>
  )
}

function splitUrl(url: string): { host: string; rest: string } {
  try {
    const parsed = new URL(url)
    return { host: parsed.host, rest: `${parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}` }
  } catch {
    return { host: url, rest: '' }
  }
}

/**
 * Address field: host emphasised and path dimmed; becomes an input on click or Ctrl+L.
 * Enter navigates the current tab; invalid input shows the "invalid address" page.
 */
export function AddressField({ className }: { className?: string }) {
  const { account, tab, elsewhere } = usePageTarget()
  const fixed = useFixedPageTarget()
  const navigate = useWorkspace((state) => state.navigate)
  // Edit mode belongs to one tab: switching tab or account leaves it automatically.
  const [editingTabId, setEditingTabId] = useState<string | null>(null)
  const editing = !elsewhere && editingTabId !== null && editingTabId === tab?.id
  const setEditing = (value: boolean) => setEditingTabId(value ? (tab?.id ?? null) : null)
  const inputRef = useRef<HTMLInputElement>(null)
  const url = tab?.url ?? ''
  const invalid = tab?.state === 'invalid-url'
  const insecure = url.startsWith('http:')
  const { host, rest } = splitUrl(url)

  useEffect(() => {
    // A tab window edits the address of its own tab; the main window that of the selected tab.
    const focus = () => setEditingTabId(fixed ? fixed.tabId : activeTabIdNow())
    window.addEventListener(FOCUS_ADDRESS_EVENT, focus)
    return () => window.removeEventListener(FOCUS_ADDRESS_EVENT, focus)
  }, [fixed])

  useEffect(() => {
    if (editing) inputRef.current?.select()
  }, [editing])

  return (
    <div
      className={cn('flex min-w-0 items-center gap-1.5 px-2.5 text-ui focus-within:outline-2 focus-within:outline-ring', className)}
      data-testid="address-field"
    >
      {invalid ? (
        <TriangleAlert className="size-3.5 shrink-0 text-unread" aria-hidden />
      ) : insecure ? (
        <LockKeyholeOpen
          className="size-3.5 shrink-0 text-unread"
          aria-label="Not secure: this page does not use an encrypted connection"
        />
      ) : (
        <LockKeyhole className="size-3.5 shrink-0 text-fg-subtle" aria-label="Secure connection" />
      )}
      {editing ? (
        <input
          key={tab?.id}
          ref={inputRef}
          aria-label="Address"
          defaultValue={url}
          disabled={!tab}
          onBlur={() => setEditing(false)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.currentTarget.blur()
            if (event.key === 'Enter' && account && tab) {
              navigate(account.id, tab.id, event.currentTarget.value)
              event.currentTarget.blur()
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-fg outline-none"
        />
      ) : (
        <button
          type="button"
          aria-label={`Address: ${url || 'empty'}. Click to edit`}
          disabled={!tab || elsewhere}
          onClick={() => setEditing(true)}
          className="min-w-0 flex-1 cursor-text truncate text-left"
        >
          {!url ? (
            <span className="text-fg-subtle">Enter an address</span>
          ) : invalid ? (
            <span className="text-fg">{url}</span>
          ) : (
            <>
              <span className="text-fg">{host}</span>
              <span className="text-fg-subtle">{rest}</span>
            </>
          )}
        </button>
      )}
      {isMockMode && url && !invalid && (
        <span
          className="shrink-0 rounded-sm bg-mock px-1 text-[10px] leading-4 font-semibold tracking-wide text-mock-fg"
          title="Locally generated mock page — not the real website"
        >
          MOCK
        </span>
      )}
      <BookmarkStar />
    </div>
  )
}

/** Global adblock switch: one setting for all accounts and all websites. */
export function AdblockButton() {
  const enabled = useWorkspace((state) => state.settings.adblock)
  const blocked = useWorkspace((state) => state.blockedCount)
  const updateSettings = useWorkspace((state) => state.updateSettings)
  const status = useBrowserState((state) => state.adblock.status)
  const waiting = enabled && (status === 'loading' || status === 'unavailable')
  const label = !enabled
    ? 'Adblock is off for all accounts. Click to turn on'
    : status === 'loading'
      ? 'Adblock is starting (downloading filter lists). Click to turn off'
      : status === 'unavailable'
        ? 'Adblock is on, but the filter lists could not be downloaded yet. Click to turn off'
        : `Adblock is on for all accounts — ${blocked.toLocaleString()} blocked since start. Click to turn off`
  return (
    <IconButton
      label={label}
      aria-pressed={enabled}
      data-testid="adblock-toggle"
      onClick={() => updateSettings({ adblock: !enabled })}
      className={cn('w-auto gap-1 px-1.5', enabled ? 'text-audio' : 'text-fg-subtle')}
    >
      {!enabled ? <ShieldOff className="size-4" /> : waiting ? <ShieldAlert className="size-4" /> : <ShieldCheck className="size-4" />}
      {enabled && <span className="text-caption font-medium text-fg-muted tabular-nums">{compactNumber(blocked)}</span>}
    </IconButton>
  )
}

function compactNumber(value: number): string {
  return value >= 10_000 ? `${Math.round(value / 1000)}k` : value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value)
}
