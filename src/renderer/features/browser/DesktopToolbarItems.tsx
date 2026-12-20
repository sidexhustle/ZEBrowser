import { ArrowDownToLine, Eye, EyeOff, FolderOpen, KeySquare, X } from 'lucide-react'
import { pluralize } from '@core/domain/identity'
import { hostOf, originOf } from '@core/domain/navigation'
import type { DownloadInfo } from '@core/ipc/contract'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { bridge } from '@/platform/bridge'
import { useRevealedPasswords } from '@/features/passwords/useRevealedPasswords'
import { useBrowserState } from '@/platform/browser-state'
import { usePageTarget } from '@/state/page-target'
import { useUi } from '@/state/ui-store'
import { IconButton } from './IconButton'

function progress(item: DownloadInfo): string {
  if (item.state === 'completed') return 'Done'
  if (item.state === 'cancelled') return 'Cancelled'
  if (item.state === 'interrupted') return 'Failed'
  if (item.totalBytes > 0) return `${Math.floor((item.receivedBytes / item.totalBytes) * 100)}%`
  return `${(item.receivedBytes / 1024 / 1024).toFixed(1)} MB`
}

/** Downloads of all accounts: progress, open, show in folder, cancel. Hidden until the first download. */
export function DownloadsButton() {
  const downloads = useBrowserState((state) => state.downloads)
  if (downloads.length === 0) return null
  const active = downloads.filter((item) => item.state === 'progressing').length
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={active ? `Downloads (${active} in progress)` : 'Downloads'}
          data-testid="downloads-button"
          className={cn('w-auto gap-1 px-1.5', active && 'text-primary')}
        >
          <ArrowDownToLine className="size-4" />
          {active > 0 && <span className="text-caption font-medium tabular-nums">{active}</span>}
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="text-caption text-fg-subtle">Downloads · saved to your Downloads folder</DropdownMenuLabel>
        {downloads.map((item) => (
          <DropdownMenuItem
            key={item.id}
            className="flex items-center gap-2"
            disabled={item.state !== 'completed' && item.state !== 'progressing'}
            onSelect={() => void bridge?.invoke(item.state === 'completed' ? 'download:open' : 'download:cancel', { downloadId: item.id })}
            data-testid="download-item"
          >
            <span className="min-w-0 flex-1 truncate">{item.fileName}</span>
            <span className="shrink-0 text-caption text-fg-subtle tabular-nums">{progress(item)}</span>
            {item.state === 'progressing' ? (
              <X className="size-3.5 text-fg-subtle" aria-label="Cancel" />
            ) : (
              item.state === 'completed' && (
                <button
                  type="button"
                  aria-label={`Show ${item.fileName} in folder`}
                  title="Show in folder"
                  className="text-fg-subtle hover:text-fg"
                  onClick={(event) => {
                    event.preventDefault()
                    void bridge?.invoke('download:showInFolder', { downloadId: item.id })
                  }}
                >
                  <FolderOpen className="size-3.5" />
                </button>
              )
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void bridge?.invoke('download:clear', {})} disabled={downloads.length === active}>
          Clear list ({pluralize(downloads.length - active, 'finished download')})
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Shown only when the page is zoomed; click resets to 100 %. */
export function ZoomButton() {
  const zoom = useBrowserState((state) => state.zoomPercent)
  if (zoom === 100) return null
  return (
    <IconButton
      label="Reset zoom"
      shortcut="Ctrl+0"
      className="w-auto px-1.5 text-caption font-medium tabular-nums"
      onClick={() => void bridge?.invoke('zoom:change', { action: 'reset' })}
    >
      {zoom}%
    </IconButton>
  )
}

const SAVED = {
  saved: (username: string) => `Password saved${username ? ` for ${username}` : ''}.`,
  updated: (username: string) => `Saved password updated${username ? ` for ${username}` : ''}.`,
  unchanged: () => 'This password is already saved.',
  'no-password': () => 'Type your username and password on the page first, then choose Save.',
} as const

/**
 * Saved passwords for the website of the page in this window, shown while it has a sign-in form.
 * Filling happens only here, in the app's own toolbar — never because of something the page does.
 * Showing passwords and managing them stay in the main window.
 */
export function LoginButton() {
  const { account, tab, elsewhere, inTabWindow } = usePageTarget()
  const formTabs = useBrowserState((state) => state.loginFormTabs)
  const logins = useBrowserState((state) => state.logins)
  const { shown, toggle, hideAll } = useRevealedPasswords()
  if (!account || !tab || elsewhere || !formTabs.includes(tab.id)) return null
  const origin = originOf(tab.url)
  const matches = logins.filter((login) => login.accountId === account.id && login.origin === origin)
  const { toast, openSettings } = useUi.getState()
  const run = async (action: () => Promise<void>) => {
    try {
      await action()
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error')
    }
  }
  const fill = (loginId: string) =>
    run(async () => {
      const result = await bridge!.invoke('logins:fill', { accountId: account.id, tabId: tab.id, loginId })
      if (result.status === 'no-form') toast('No sign-in form was found on this page.', 'error')
    })
  const save = () =>
    run(async () => {
      const result = await bridge!.invoke('logins:saveFromPage', { accountId: account.id, tabId: tab.id })
      toast(SAVED[result.status](result.username ?? ''), result.status === 'no-password' ? 'error' : 'success')
    })
  return (
    <DropdownMenu onOpenChange={(open) => !open && hideAll()}>
      <DropdownMenuTrigger asChild>
        <IconButton
          label="Saved passwords for this website"
          data-testid="login-button"
          className={cn(matches.length > 0 && 'text-primary')}
        >
          <KeySquare className="size-4" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="truncate text-caption text-fg-subtle">
          {hostOf(origin)} · {account.name}
        </DropdownMenuLabel>
        {matches.length === 0 && <DropdownMenuItem disabled>No saved password for this account</DropdownMenuItem>}
        {matches.map((login) => {
          const who = login.username || '(no username)'
          const password = shown[login.id]
          return (
            <DropdownMenuItem
              key={login.id}
              disabled={!login.readable}
              onSelect={() => void fill(login.id)}
              className="flex items-center gap-2"
              data-testid="login-fill"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">Fill {who}</span>
                {password !== undefined && (
                  <span className="block truncate font-mono text-caption text-fg-muted" data-testid="login-password">
                    {password}
                  </span>
                )}
              </span>
              {!login.readable ? (
                <span className="text-caption text-fg-subtle">saved elsewhere</span>
              ) : inTabWindow ? null : (
                <button
                  type="button"
                  aria-label={`${password === undefined ? 'Show' : 'Hide'} the password for ${who}`}
                  title={password === undefined ? 'Show password' : 'Hide password'}
                  className="text-fg-subtle hover:text-fg"
                  onClick={(event) => {
                    // Keeps the menu open and does not fill.
                    event.preventDefault()
                    void run(() => toggle(login.id))
                  }}
                  data-testid="login-show"
                >
                  {password === undefined ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                </button>
              )}
            </DropdownMenuItem>
          )
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void save()} data-testid="login-save">
          Save the login on this page
        </DropdownMenuItem>
        {!inTabWindow && <DropdownMenuItem onSelect={() => openSettings('passwords')}>Manage passwords…</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
