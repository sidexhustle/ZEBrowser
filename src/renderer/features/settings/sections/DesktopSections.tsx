import { useState } from 'react'
import { Bell, Copy, Download, ExternalLink, Eye, EyeOff, FolderOpen, Monitor, RefreshCw, Trash2 } from 'lucide-react'
import { hostOf } from '@core/domain/navigation'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { IconButton } from '@/features/browser/IconButton'
import { readPassword, useRevealedPasswords } from '@/features/passwords/useRevealedPasswords'
import { bridge, isDesktop } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { SectionTitle, SettingGroup, SettingRow } from '../SettingRow'

const PERMISSION_LABELS: Record<string, string> = {
  notifications: 'Notifications',
  'media:audio': 'Microphone',
  'media:video': 'Camera',
  geolocation: 'Location',
  'clipboard-read': 'Read clipboard',
}

export function WindowsNotificationRow() {
  const status = useBrowserState((state) => state.notificationStatus)
  const portable = useBrowserState((state) => state.app?.portable)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const toggle = async () => {
    if (!bridge) return
    setBusy(true)
    setError(null)
    try {
      await bridge.invoke(status.windowsRegistered ? 'notifications:disableWindows' : 'notifications:enableWindows', {})
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Windows notification setup failed.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <SettingRow
      label="Windows notifications"
      description={
        error ??
        (status.windowsRegistered
          ? 'Enabled for this portable copy. Windows notification settings still control banners.'
          : 'Optional: create a Start Menu shortcut so Windows can deliver account notifications. No installation or administrator rights. Use the portable build.')
      }
    >
      <Button variant="outline" size="sm" disabled={busy || !portable || !status.supported} onClick={() => void toggle()}>
        <Bell /> {status.windowsRegistered ? 'Remove notification shortcut' : 'Enable Windows notifications'}
      </Button>
    </SettingRow>
  )
}

/** Portable Windows build: a desktop shortcut with the ZE icon that starts this copy directly. */
export function DesktopShortcutRow() {
  const portable = useBrowserState((state) => state.app?.portable)
  const [busy, setBusy] = useState(false)
  const create = async () => {
    setBusy(true)
    try {
      await bridge!.invoke('app:createDesktopShortcut', {})
      useUi.getState().toast('Shortcut “ZE Browser” is on your desktop. Right-click it to pin it to the taskbar or to Start.', 'success')
    } catch (error) {
      useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <SettingRow
      label="Desktop shortcut"
      description={
        portable
          ? 'Start ZE Browser from a shortcut with its icon. You never need Start.bat or Update.bat for daily use; updates happen in Settings › About.'
          : 'Available in the portable Windows build.'
      }
    >
      <Button variant="outline" size="sm" disabled={busy || !portable} onClick={() => void create()} data-testid="create-shortcut">
        <Monitor /> Create desktop shortcut
      </Button>
    </SettingRow>
  )
}

/** Remembered answers to website permission requests, per account. */
export function PermissionsSection() {
  const decisions = useBrowserState((state) => state.permissions)
  const accounts = useWorkspace((state) => state.accounts)
  return (
    <>
      <SectionTitle
        title="Website permissions"
        description="Websites must ask before showing notifications or using your camera, microphone or location. Answers you chose to remember are listed here, separately for each account."
      />
      {decisions.length === 0 && (
        <SettingGroup>
          <SettingRow
            label="No remembered permissions"
            description="When a website asks, your answer appears here if you tick “Remember for this website”."
          />
        </SettingGroup>
      )}
      {accounts
        .filter((account) => decisions.some((decision) => decision.accountId === account.id))
        .map((account) => (
          <SettingGroup key={account.id} title={account.name}>
            {decisions
              .filter((decision) => decision.accountId === account.id)
              .map((decision) => (
                <SettingRow
                  key={`${decision.origin}-${decision.permission}`}
                  label={`${hostOf(decision.origin)} · ${PERMISSION_LABELS[decision.permission] ?? decision.permission}`}
                  description={decision.allow ? 'Allowed' : 'Blocked'}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void bridge?.invoke('permissions:revoke', {
                        accountId: decision.accountId,
                        origin: decision.origin,
                        permission: decision.permission,
                      })
                    }
                  >
                    <Trash2 /> Forget
                  </Button>
                </SettingRow>
              ))}
          </SettingGroup>
        ))}
    </>
  )
}

/** Adblock status shown in Settings › Privacy (desktop app). */
export function AdblockStatusRows() {
  const adblock = useBrowserState((state) => state.adblock)
  const blocked = useWorkspace((state) => state.blockedCount)
  const status =
    adblock.status === 'active'
      ? `Active. Filter lists from ${adblock.listsUpdatedAt ? new Date(adblock.listsUpdatedAt).toLocaleDateString() : 'an unknown date'}; they are updated weekly.`
      : adblock.status === 'loading'
        ? 'Downloading filter lists…'
        : adblock.status === 'unavailable'
          ? (adblock.error ?? 'Filter lists are not available yet.')
          : 'Off.'
  return (
    <>
      <SettingRow label="Status" description={status}>
        <Button
          variant="outline"
          size="sm"
          disabled={adblock.status === 'off' || adblock.status === 'loading'}
          onClick={() => void bridge?.invoke('adblock:update', {})}
        >
          <RefreshCw /> Update now
        </Button>
      </SettingRow>
      <SettingRow label="Blocked since start" description="Ads and trackers blocked since ZE Browser started.">
        <span className="text-ui tabular-nums">{blocked.toLocaleString()}</span>
      </SettingRow>
    </>
  )
}

/** Version and data folder (desktop app). */
export function DesktopAboutRows() {
  const app = useBrowserState((state) => state.app)
  const updates = useBrowserState((state) => state.updates)
  const [error, setError] = useState<string | null>(null)
  const busy = updates.status === 'checking' || updates.status === 'downloading' || updates.status === 'installing'
  const available = updates.status === 'available'
  const perform = async (install: boolean) => {
    if (!bridge) return
    setError(null)
    try {
      await bridge.invoke(install ? 'updates:install' : 'updates:check', {})
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The update request failed.')
    }
  }
  const updateMessage =
    updates.status === 'no-release'
      ? 'No stable release has been published yet.'
      : updates.status === 'checking'
        ? 'Checking GitHub Releases...'
        : updates.status === 'current'
          ? `Latest stable version: ${updates.latestVersion}. Your version is up to date or newer.`
          : updates.status === 'available'
            ? `Version ${updates.version} is available (${(updates.totalBytes / 1024 / 1024).toFixed(1)} MB). Save your website work before restarting.`
            : updates.status === 'downloading'
              ? `Downloading ${updates.version}: ${(updates.receivedBytes / 1024 / 1024).toFixed(1)} of ${(updates.totalBytes / 1024 / 1024).toFixed(1)} MB.`
              : updates.status === 'installing'
                ? 'Closing safely and installing. ZE Browser will restart; your data is kept.'
                : updates.status === 'error'
                  ? updates.message
                  : 'Checks GitHub Releases only when you click. No automatic checks or downloads.'
  if (!app) return null
  return (
    <>
      <SettingRow label={`ZE Browser ${app.version}`} description={`Electron ${app.electron} · Chromium ${app.chrome}`} />
      <SettingRow label="Updates" description={error ?? updateMessage}>
        <div className="flex gap-2">
          {available && (
            <Button variant="outline" size="sm" disabled={!updates.canInstall} onClick={() => void perform(true)}>
              <Download /> Download and restart
            </Button>
          )}
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void perform(false)}>
            <RefreshCw /> {updates.status === 'error' ? 'Try again' : 'Check for updates'}
          </Button>
        </div>
      </SettingRow>
      {available && !updates.canInstall && (
        <SettingRow
          label="Portable build required"
          description="Install updates from the portable app with its default data folder, not the development server or unpacked build."
        />
      )}
      <SettingRow label="Release notes" description="Official releases and downloads on GitHub.">
        <Button variant="ghost" size="sm" onClick={() => void bridge?.invoke('updates:openRelease', {})}>
          <ExternalLink /> Open release page
        </Button>
      </SettingRow>
      <SettingRow
        label="Your data folder"
        description={`${app.dataDir}${app.portable ? ' — portable: keep this folder when you update or move ZE Browser.' : ''}`}
      >
        <Button variant="outline" size="sm" onClick={() => void bridge?.invoke('app:openDataFolder', {})}>
          <FolderOpen /> Open
        </Button>
      </SettingRow>
      <SettingRow
        label="Privacy"
        description="No account, no cloud sync and no usage statistics. Only the websites you open, adblock filter downloads, and update checks/downloads you explicitly start."
      />
    </>
  )
}

/** Saved website passwords per account (never shown): offer to save, delete. */
export function PasswordsSection() {
  const offer = useWorkspace((state) => state.settings.savePasswords)
  const accounts = useWorkspace((state) => state.accounts)
  const logins = useBrowserState((state) => state.logins)
  const { updateSettings } = useWorkspace.getState()
  const { shown, toggle } = useRevealedPasswords()
  const act = async (action: () => Promise<void>) => {
    try {
      await action()
    } catch (error) {
      useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
    }
  }
  const copy = (loginId: string, who: string) =>
    act(async () => {
      await navigator.clipboard.writeText(await readPassword(loginId))
      useUi.getState().toast(`Password for ${who} copied`, 'success')
    })
  return (
    <>
      <SectionTitle
        title="Passwords"
        description="After you sign in on a website, ZE Browser can save the password for that account. When the website asks again, choose the key in the toolbar to fill it. Choose the eye to see a password. Passwords are encrypted for your Windows user and are never given to other accounts or other websites."
      />
      <SettingGroup>
        <SettingRow
          htmlFor="save-passwords"
          label="Offer to save passwords"
          description="Ask after each sign-in on a secure (HTTPS) website. Saved passwords are kept when you switch this off."
        >
          <Switch id="save-passwords" checked={offer} onCheckedChange={(value) => updateSettings({ savePasswords: value })} />
        </SettingRow>
      </SettingGroup>
      {logins.length === 0 && (
        <SettingGroup>
          <SettingRow
            label="No saved passwords"
            description={
              isDesktop
                ? 'Sign in on a website and choose Save password, or use the key in the toolbar. To bring passwords to another computer, export them in Backup and restore.'
                : 'Saved passwords are available in the desktop app.'
            }
          />
        </SettingGroup>
      )}
      {accounts
        .filter((account) => logins.some((login) => login.accountId === account.id))
        .map((account) => (
          <SettingGroup key={account.id} title={account.name}>
            {logins
              .filter((login) => login.accountId === account.id)
              .map((login) => {
                const who = login.username || hostOf(login.origin)
                const password = shown[login.id]
                return (
                  <SettingRow
                    key={login.id}
                    label={`${hostOf(login.origin)} · ${login.username || '(no username)'}`}
                    description={
                      !login.readable ? (
                        'Saved on another computer or Windows user — cannot be used here. Import it from a protected export, or save it again.'
                      ) : password !== undefined ? (
                        <span className="font-mono text-fg select-all" data-testid="login-password">
                          {password}
                        </span>
                      ) : (
                        `Saved ${new Date(login.updatedAt).toLocaleDateString()}`
                      )
                    }
                  >
                    {login.readable && (
                      <>
                        <IconButton
                          label={`${password === undefined ? 'Show' : 'Hide'} the password for ${who}`}
                          onClick={() => void act(() => toggle(login.id))}
                          data-testid="login-show"
                        >
                          {password === undefined ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                        </IconButton>
                        <IconButton
                          label={`Copy the password for ${who}`}
                          onClick={() => void copy(login.id, who)}
                          data-testid="login-copy"
                        >
                          <Copy className="size-4" />
                        </IconButton>
                      </>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete the saved password for ${login.username || hostOf(login.origin)} (${account.name})`}
                      onClick={() => void bridge?.invoke('logins:delete', { loginId: login.id })}
                      data-testid="login-delete"
                    >
                      <Trash2 /> Delete
                    </Button>
                  </SettingRow>
                )
              })}
          </SettingGroup>
        ))}
    </>
  )
}
