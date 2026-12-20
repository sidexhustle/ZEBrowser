import { Moon, Sun } from 'lucide-react'
import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { SHORTCUTS } from '@core/shortcuts'
import { SIDEBAR_WIDTH } from '@core/domain/types'
import { accountSite } from '@core/domain/sites'
import type { NotificationMode } from '@core/domain/types'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { cn } from '@/lib/utils'
import { setSidebarWidth, setTheme, useSidebarWidth, useTheme } from '@/state/preferences-store'
import { isDesktop } from '@/platform/bridge'
import { AdblockStatusRows, DesktopAboutRows, DesktopShortcutRow, WindowsNotificationRow } from './DesktopSections'
import { MemoryUsageRows } from './MemoryUsageRows'
import { useAvatarTexts, useGroupedAccounts } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { SectionTitle, SettingGroup, SettingRow } from '../SettingRow'

export function GeneralSection() {
  const startup = useWorkspace((state) => state.settings.startup)
  const { updateSettings } = useWorkspace.getState()
  return (
    <>
      <SectionTitle title="General" />
      <SettingGroup>
        <SettingRow
          label="When ZE Browser starts"
          description="Other accounts start asleep and load when you select them."
          htmlFor="startup"
        >
          <Select value={startup} onValueChange={(value) => updateSettings({ startup: value as 'last-account' | 'first-account' })}>
            <SelectTrigger id="startup" className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="last-account">Open the last used account</SelectItem>
              <SelectItem value="first-account">Open the first account</SelectItem>
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow label="New tabs" description="A new tab opens the home page of the current account (change it in Manage Accounts)." />
        <SettingRow label="Language" description="English (more languages later)." />
        {isDesktop && <DesktopShortcutRow />}
      </SettingGroup>
    </>
  )
}

export function AppearanceSection() {
  const theme = useTheme()
  const width = useSidebarWidth()
  return (
    <>
      <SectionTitle title="Appearance" />
      <SettingGroup>
        <SettingRow label="Theme">
          <div className="flex rounded-md bg-hover p-0.5" role="radiogroup" aria-label="Theme">
            {(['dark', 'light'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                onClick={() => setTheme(value)}
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-sm px-3 text-label',
                  theme === value ? 'bg-raised text-fg shadow-sm' : 'text-fg-muted hover:text-fg',
                )}
              >
                {value === 'dark' ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
                {value === 'dark' ? 'Dark' : 'Light'}
              </button>
            ))}
          </div>
        </SettingRow>
        <SettingRow
          label="Sidebar width"
          description="Drag the right edge of the sidebar to resize it; below 150 px it shows avatars only."
        >
          <span className="text-label text-fg-muted tabular-nums">{width} px</span>
          <Button variant="outline" size="sm" onClick={() => setSidebarWidth(SIDEBAR_WIDTH.default)}>
            Reset
          </Button>
        </SettingRow>
      </SettingGroup>
    </>
  )
}

const SLEEP_OPTIONS = [
  { value: 0, label: 'Never' },
  { value: 1, label: 'After 1 minute (for trying it out)' },
  { value: 5, label: 'After 5 minutes' },
  { value: 15, label: 'After 15 minutes' },
  { value: 30, label: 'After 30 minutes' },
  { value: 60, label: 'After 1 hour' },
  { value: 120, label: 'After 2 hours' },
]

export function PerformanceSection() {
  const sleepAfter = useWorkspace((state) => state.settings.sleepAfterMinutes)
  const sessions = useWorkspace((state) => state.sessions)
  const accounts = useGroupedAccounts().flatMap((entry) => entry.accounts)
  const avatarTexts = useAvatarTexts()
  const { updateSettings, updateAccount, sleepAllBackground } = useWorkspace.getState()
  const asleep = Object.values(sessions).filter((session) => session.sleeping).length
  return (
    <>
      <SectionTitle
        title="Performance"
        description="Sleeping accounts free memory and stop background activity. They stay signed in and wake up with one click."
      />
      <SettingGroup>
        <SettingRow label="Put background accounts to sleep" htmlFor="sleep-after">
          <Select value={String(sleepAfter)} onValueChange={(value) => updateSettings({ sleepAfterMinutes: Number(value) })}>
            <SelectTrigger id="sleep-after" className="w-60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SLEEP_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={String(option.value)}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow label="Sleep all background accounts now" description={`${asleep} of ${accounts.length} accounts are asleep.`}>
          <Button variant="outline" size="sm" onClick={sleepAllBackground}>
            Sleep now
          </Button>
        </SettingRow>
      </SettingGroup>
      {isDesktop && <MemoryUsageRows />}
      <SettingGroup title="Never sleep (exceptions)">
        {accounts.map((account) => (
          <SettingRow
            key={account.id}
            label={
              <span className="flex items-center gap-2" style={{ '--avatar-ring': 'var(--raised)' } as React.CSSProperties}>
                <AccountAvatar account={account} text={avatarTexts.get(account.id) ?? ''} size={20} />
                {account.name}
                <span className="text-label text-fg-subtle">{accountSite(account).name}</span>
              </span>
            }
          >
            <Switch
              checked={account.neverSleep}
              aria-label={`Never sleep: ${account.name}`}
              onCheckedChange={(neverSleep) => updateAccount(account.id, { neverSleep })}
            />
          </SettingRow>
        ))}
      </SettingGroup>
    </>
  )
}

export function PrivacySection() {
  const adblock = useWorkspace((state) => state.settings.adblock)
  const blocked = useWorkspace((state) => state.blockedCount)
  const { updateSettings } = useWorkspace.getState()
  return (
    <>
      <SectionTitle
        title="Privacy and adblocking"
        description="Everything stays on this computer. ZE Browser has no account, cloud sync or tracking."
      />
      <SettingGroup>
        <SettingRow
          htmlFor="adblock"
          label="Block ads and trackers"
          description="One setting for all accounts and all websites. The shield in the toolbar switches it too."
        >
          <Switch id="adblock" checked={adblock} onCheckedChange={(value) => updateSettings({ adblock: value })} />
        </SettingRow>
        {isDesktop ? (
          <AdblockStatusRows />
        ) : (
          <SettingRow label="Blocked since start" description="Simulated in the prototype.">
            <span className="text-ui tabular-nums">{blocked.toLocaleString()}</span>
          </SettingRow>
        )}
      </SettingGroup>
      <SettingGroup title="Login sessions">
        <SettingRow
          label="Each account has its own isolated session"
          description="Cookies and website data are never shared between accounts and are never included in backups. Saved passwords leave this computer only in an export protected by a file password."
        />
      </SettingGroup>
    </>
  )
}

export function NotificationsSection() {
  const settings = useWorkspace((state) => state.settings)
  const accounts = useGroupedAccounts().flatMap((entry) => entry.accounts)
  const { updateSettings, updateAccount } = useWorkspace.getState()
  return (
    <>
      <SectionTitle
        title="Notifications"
        description={
          isDesktop
            ? 'Unread counts come from the websites (for example “(3) Facebook” in the page title). Desktop notifications need the website’s permission.'
            : 'Unread counts come from the websites (simulated in the prototype).'
        }
      />
      <SettingGroup>
        <SettingRow htmlFor="notifications" label="Show notifications from websites">
          <Switch
            id="notifications"
            checked={settings.notifications}
            onCheckedChange={(value) => updateSettings({ notifications: value })}
          />
        </SettingRow>
        {isDesktop && <WindowsNotificationRow />}
        <SettingRow label="Unread badge style" htmlFor="badge-style">
          <Select value={settings.badgeStyle} onValueChange={(value) => updateSettings({ badgeStyle: value as 'count' | 'dot' })}>
            <SelectTrigger id="badge-style" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="count">Number</SelectItem>
              <SelectItem value="dot">Dot only</SelectItem>
            </SelectContent>
          </Select>
        </SettingRow>
      </SettingGroup>
      <SettingGroup title="Per account">
        {accounts.map((account) => (
          <SettingRow key={account.id} label={account.name} description={accountSite(account).name}>
            <Select
              value={account.notifications}
              onValueChange={(value) => updateAccount(account.id, { notifications: value as NotificationMode })}
            >
              <SelectTrigger className="w-48" aria-label={`Notifications for ${account.name}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Badge and pop-ups</SelectItem>
                <SelectItem value="badge-only">Badge only, no pop-ups</SelectItem>
                <SelectItem value="off">Off</SelectItem>
              </SelectContent>
            </Select>
          </SettingRow>
        ))}
      </SettingGroup>
    </>
  )
}

export function ShortcutsSection() {
  const sections = ['Accounts', 'Tabs', 'Page', 'App'] as const
  return (
    <>
      <SectionTitle title="Keyboard shortcuts" description="Customising shortcuts is planned for a later version." />
      {sections.map((section) => (
        <SettingGroup key={section} title={section}>
          {SHORTCUTS.filter((item) => item.section === section).map((item) => (
            <SettingRow key={item.keys} label={item.action}>
              <kbd className="rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-sans text-label text-fg-muted">{item.keys}</kbd>
            </SettingRow>
          ))}
        </SettingGroup>
      ))}
    </>
  )
}

export function AboutSection() {
  return isDesktop ? (
    <>
      <SectionTitle title="About" />
      <SettingGroup>
        <DesktopAboutRows />
      </SettingGroup>
    </>
  ) : (
    <MockAboutSection />
  )
}

function MockAboutSection() {
  const { loadSample, resetToFirstLaunch } = useWorkspace.getState()
  const { closeSettings, toast } = useUi.getState()
  const [confirmReset, setConfirmReset] = useState(false)
  return (
    <>
      <SectionTitle title="About" />
      <SettingGroup>
        <SettingRow label="ZE Browser (working name)" description="Version 0.1 — interactive UI prototype, Phase 1." />
        <SettingRow
          label="Prototype"
          description="Websites are simulated with local mock pages. No real website is loaded, nothing is signed in and no data leaves this computer."
        />
      </SettingGroup>
      <SettingGroup title="Prototype data">
        <SettingRow label="Load sample accounts" description="Replaces the current accounts with synthetic ones.">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              loadSample('default')
              closeSettings()
              toast('Loaded 15 sample accounts', 'success')
            }}
          >
            15 accounts
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              loadSample('stress')
              closeSettings()
              toast('Loaded 38 sample accounts (stress test)', 'success')
            }}
          >
            38 accounts
          </Button>
        </SettingRow>
        <SettingRow label="Start over" description="Removes all accounts and settings and shows the first-launch screen.">
          <Button variant="destructive" size="sm" onClick={() => setConfirmReset(true)}>
            Reset…
          </Button>
        </SettingRow>
      </SettingGroup>
      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-heading">Remove everything?</AlertDialogTitle>
            <AlertDialogDescription className="text-ui text-fg-muted">
              All accounts, groups and settings in this prototype are removed and the first-launch screen is shown.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                resetToFirstLaunch()
                closeSettings()
              }}
            >
              Remove everything
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
