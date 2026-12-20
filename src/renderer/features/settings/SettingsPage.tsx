import {
  Bell,
  Bookmark,
  Command,
  DatabaseBackup,
  Gauge,
  Info,
  KeyRound,
  KeySquare,
  Layers,
  Palette,
  Settings2,
  Shield,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState, type ComponentType } from 'react'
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
import { IconButton } from '@/features/browser/IconButton'
import { ZeLogo } from '@/features/browser/ZeLogo'
import { cn } from '@/lib/utils'
import { isDesktop } from '@/platform/bridge'
import { useOverlay } from '@/state/overlay'
import { useUi, type SettingsSection } from '@/state/ui-store'
import { AccountsSection } from './sections/AccountsSection'
import { BackupSection } from './sections/BackupSection'
import { BookmarksSection } from './sections/BookmarksSection'
import { PasswordsSection, PermissionsSection } from './sections/DesktopSections'
import { GroupsSection } from './sections/GroupsSection'
import {
  AboutSection,
  AppearanceSection,
  GeneralSection,
  NotificationsSection,
  PerformanceSection,
  PrivacySection,
  ShortcutsSection,
} from './sections/SimpleSections'

const SECTIONS: { id: SettingsSection; label: string; icon: ComponentType<{ className?: string }>; render: () => React.ReactElement }[] = [
  { id: 'general', label: 'General', icon: Settings2, render: GeneralSection },
  { id: 'appearance', label: 'Appearance', icon: Palette, render: AppearanceSection },
  { id: 'accounts', label: 'Manage accounts', icon: Users, render: AccountsSection },
  { id: 'groups', label: 'Account groups', icon: Layers, render: GroupsSection },
  { id: 'performance', label: 'Performance', icon: Gauge, render: PerformanceSection },
  { id: 'privacy', label: 'Privacy and adblocking', icon: Shield, render: PrivacySection },
  { id: 'permissions', label: 'Website permissions', icon: KeyRound, render: PermissionsSection },
  { id: 'passwords', label: 'Passwords', icon: KeySquare, render: PasswordsSection },
  { id: 'bookmarks', label: 'Bookmarks', icon: Bookmark, render: BookmarksSection },
  { id: 'notifications', label: 'Notifications', icon: Bell, render: NotificationsSection },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: Command, render: ShortcutsSection },
  { id: 'backup', label: 'Backup and restore', icon: DatabaseBackup, render: BackupSection },
  { id: 'about', label: 'About', icon: Info, render: AboutSection },
]

/** Full-window settings page. Leaving a form with unsaved changes asks first. */
export function SettingsPage() {
  const section = useUi((state) => state.settingsSection)
  const dirty = useUi((state) => state.hasUnsavedChanges)
  const { openSettings, closeSettings, setUnsavedChanges } = useUi.getState()
  const [pending, setPending] = useState<(() => void) | null>(null)
  // Covers the whole window: web pages are hidden while settings are open.
  useOverlay()

  const guard = (action: () => void) => {
    if (dirty) setPending(() => action)
    else action()
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper]')) return
      if (useUi.getState().hasUnsavedChanges) setPending(() => closeSettings)
      else closeSettings()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeSettings])

  const Current = SECTIONS.find((item) => item.id === section)?.render ?? GeneralSection

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-canvas" role="region" aria-label="Settings" data-testid="settings-page">
      {isDesktop && (
        // Title bar row: moves the window and leaves room for the Windows caption buttons.
        <div className="app-drag flex h-9 shrink-0 items-center gap-2 border-b border-line bg-chrome px-3 text-label text-fg-muted">
          <ZeLogo size={16} /> ZE Browser — Settings
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <nav className="flex w-60 shrink-0 flex-col gap-0.5 border-r border-line bg-sidebar p-2" aria-label="Settings sections">
          <div className="flex h-9 items-center px-2 text-title font-semibold">Settings</div>
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={section === id ? 'page' : undefined}
              onClick={() => guard(() => openSettings(id))}
              className={cn(
                'flex h-8 items-center gap-2.5 rounded-md px-2 text-left text-ui',
                section === id ? 'bg-selected font-semibold text-fg' : 'text-fg-muted hover:bg-hover hover:text-fg',
              )}
            >
              <Icon className="size-4 shrink-0" />
              {label}
            </button>
          ))}
        </nav>
        <div className="relative min-w-0 flex-1 overflow-y-auto">
          <IconButton label="Close settings" shortcut="Esc" className="absolute top-2 right-2" onClick={() => guard(closeSettings)}>
            <X className="size-4" />
          </IconButton>
          {dirty && (
            <div
              className="sticky top-0 z-10 flex h-9 items-center gap-2 border-b border-line bg-mock px-6 text-label font-medium text-mock-fg"
              role="status"
            >
              You have unsaved changes — save or cancel them below.
            </div>
          )}
          <div className="mx-auto max-w-3xl px-8 py-8">
            <Current />
          </div>
        </div>
      </div>

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-heading">Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription className="text-ui text-fg-muted">
              The changes you made to the account are not saved yet.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setUnsavedChanges(false)
                pending?.()
                setPending(null)
              }}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
