import { CircleAlert, CircleCheck, Download, FileUp } from 'lucide-react'
import { useState } from 'react'
import { pluralize } from '@core/domain/identity'
import type { ImportChoice } from '@core/ipc/contract'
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { bridge } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { SectionTitle, SettingGroup, SettingRow } from '../SettingRow'
import { Messages } from './BackupMessages'

type Ready = Extract<ImportChoice, { status: 'ready' }>
type Invalid = Extract<ImportChoice, { status: 'invalid' }>

/** Same minimum as the main process (FILE_PASSWORD_MIN). */
const FILE_PASSWORD_MIN = 10

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Export: groups, accounts with pictures, settings and — protected by a file password — saved passwords. */
function ExportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const logins = useBrowserState((state) => state.logins)
  const readable = logins.filter((login) => login.readable).length
  const { toast } = useUi.getState()
  const [include, setInclude] = useState(true)
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const withPasswords = include && readable > 0
  const tooShort = withPasswords && password.length < FILE_PASSWORD_MIN
  const mismatch = withPasswords && repeat !== password
  const close = () => {
    setPassword('')
    setRepeat('')
    onOpenChange(false)
  }
  const exportConfig = async () => {
    setBusy(true)
    try {
      const result = await bridge!.invoke(
        'backup:export',
        withPasswords ? { includePasswords: true, password } : { includePasswords: false },
      )
      if (result.status === 'saved') {
        const extra = result.passwords ? ` with ${pluralize(result.passwords, 'saved password')}` : ''
        toast(`Configuration exported to ${result.fileName ?? 'the chosen file'}${extra}`, 'success')
        close()
      }
    } catch (error) {
      toast(message(error), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(value) => (value ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-md" aria-describedby="export-description">
        <DialogHeader>
          <DialogTitle className="text-heading">Export configuration</DialogTitle>
          <DialogDescription id="export-description" className="text-ui text-fg-muted">
            Groups, accounts with their pictures and icons, and settings are saved to a .json file.
          </DialogDescription>
        </DialogHeader>
        {readable > 0 && (
          <div className="flex flex-col gap-3">
            <label className="flex items-start gap-2 text-ui">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={include}
                onChange={(event) => setInclude(event.target.checked)}
                data-testid="export-include-passwords"
              />
              <span>
                Include {pluralize(readable, 'saved password')}
                <span className="block text-label text-fg-muted">
                  Protected with a file password. You need it to import the file on another computer; it cannot be recovered.
                </span>
              </span>
            </label>
            {include && (
              <div className="grid gap-2">
                <Label htmlFor="export-password">File password (at least {FILE_PASSWORD_MIN} characters)</Label>
                <Input
                  id="export-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <Label htmlFor="export-password-repeat">Repeat the file password</Label>
                <Input
                  id="export-password-repeat"
                  type="password"
                  autoComplete="new-password"
                  value={repeat}
                  onChange={(event) => setRepeat(event.target.value)}
                />
                {password.length > 0 && tooShort && <p className="text-label text-unread">Use at least {FILE_PASSWORD_MIN} characters.</p>}
                {!tooShort && repeat.length > 0 && mismatch && <p className="text-label text-unread">The passwords are not the same.</p>}
              </div>
            )}
          </div>
        )}
        {logins.length > readable && (
          <p className="text-label text-fg-muted">
            {pluralize(logins.length - readable, 'password')} saved on another computer cannot be exported from here.
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => void exportConfig()} disabled={busy || tooShort || mismatch} data-testid="export-confirm">
            <Download /> Export…
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function DesktopBackupSection() {
  const groups = useWorkspace((state) => state.groups)
  const accounts = useWorkspace((state) => state.accounts)
  const logins = useBrowserState((state) => state.logins)
  const { toast, closeSettings } = useUi.getState()
  const [choice, setChoice] = useState<Ready | Invalid | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [filePassword, setFilePassword] = useState('')
  const [skipPasswords, setSkipPasswords] = useState(false)
  const [restorePermissions, setRestorePermissions] = useState(true)
  const [importError, setImportError] = useState<string | null>(null)

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    try {
      await action()
    } catch (error) {
      toast(message(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  const exportConfig = () => {
    if (logins.length > 0) {
      setExporting(true)
      return
    }
    void run(async () => {
      const result = await bridge!.invoke('backup:export', { includePasswords: false })
      if (result.status === 'saved') toast(`Configuration exported to ${result.fileName ?? 'the chosen file'}`, 'success')
    })
  }

  const chooseFile = () =>
    run(async () => {
      const result = await bridge!.invoke('backup:chooseImport', {})
      if (result.status === 'cancelled') return
      setChoice(result)
      setFilePassword('')
      setSkipPasswords(false)
      setRestorePermissions(true)
      setImportError(null)
    })

  const applyImport = async (ready: Ready) => {
    setBusy(true)
    setImportError(null)
    try {
      const withPasswords = ready.passwords !== null && !skipPasswords
      const result = await bridge!.invoke('backup:applyImport', {
        token: ready.token,
        ...(withPasswords ? { password: filePassword } : { skipPasswords: true }),
        restorePermissions,
      })
      setChoice(null)
      setFilePassword('')
      closeSettings()
      const parts = [
        result.passwordsAdded ? pluralize(result.passwordsAdded, 'saved password') : '',
        result.bookmarks
          ? `${pluralize(result.bookmarks, 'bookmark or folder', 'bookmarks and folders')}${result.bookmarkFolder ? ` (in the folder “${result.bookmarkFolder}”)` : ''}`
          : '',
        result.permissionsAdded ? pluralize(result.permissionsAdded, 'website permission') : '',
      ].filter(Boolean)
      const added = parts.length > 0 ? ` with ${parts.join(', ')}` : ''
      toast(`Imported ${pluralize(ready.accounts, 'account')}${added}.`, 'success')
      if (result.problems.length > 0) toast(result.problems.join(' '), 'error')
    } catch (error) {
      // The preview stays: a wrong file password can be corrected (nothing was changed).
      setImportError(message(error))
    } finally {
      setBusy(false)
    }
  }

  const needsPassword = choice?.status === 'ready' && choice.passwords !== null && !skipPasswords

  return (
    <>
      <SectionTitle
        title="Backup and restore"
        description="A backup contains your groups, accounts (names, home pages, colours, pictures), settings, bookmarks, the open tabs of each account and the website permissions you allowed or blocked — and, only if you include them, your saved passwords, protected by a file password."
      />
      <div className="rounded-lg border border-line px-4 py-3 text-label text-fg-muted" data-testid="not-exported">
        <p className="font-semibold text-fg">Never in a backup</p>
        <ul className="list-disc pl-4">
          <li>
            Cookies and website storage — the logins: after importing on another computer, sign in to each account once (saved passwords are
            filled with the key in the toolbar).
          </li>
          <li>Browsing history, zoom levels, the window size and position, and the download list.</li>
        </ul>
        <p className="pt-1">The file contains the addresses of your open tabs and bookmarks as readable text: keep it private.</p>
      </div>
      <SettingGroup>
        <SettingRow
          label="Export configuration"
          description={`${pluralize(groups.length, 'group')}, ${pluralize(accounts.length, 'account')}${
            logins.length ? `, ${pluralize(logins.length, 'saved password')}` : ''
          }, bookmarks, open tabs, website permissions and your settings as a .json file.`}
        >
          <Button variant="outline" size="sm" onClick={exportConfig} disabled={busy || accounts.length === 0} data-testid="export-config">
            <Download /> Export…
          </Button>
        </SettingRow>
        <SettingRow
          label="Import configuration"
          description="Choose a file; you see a preview before anything changes. A copy of your current configuration is saved automatically first."
        >
          <Button variant="outline" size="sm" onClick={() => void chooseFile()} disabled={busy} data-testid="import-config">
            <FileUp /> Choose file…
          </Button>
        </SettingRow>
      </SettingGroup>

      {choice && (
        <section className="rounded-lg border border-line bg-raised p-4" data-testid="import-preview" aria-live="polite">
          <div className="flex items-center gap-2 pb-3 text-title font-semibold">
            {choice.status === 'ready' ? <CircleCheck className="size-5 text-audio" /> : <CircleAlert className="size-5 text-unread" />}
            {choice.status === 'ready' ? 'Ready to import' : 'This file cannot be imported'}
            <span className="truncate text-label font-normal text-fg-subtle">{choice.fileName}</span>
          </div>
          {choice.status === 'ready' ? (
            <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 pb-3 text-ui">
                <dt className="text-fg-muted">Groups</dt>
                <dd>{choice.groups}</dd>
                <dt className="text-fg-muted">Accounts</dt>
                <dd>{choice.accounts}</dd>
                <dt className="text-fg-muted">Saved passwords</dt>
                <dd>{choice.passwords === null ? 'none' : `${choice.passwords} (protected by a file password)`}</dd>
                <dt className="text-fg-muted">Exported</dt>
                <dd>{choice.exportedAt ? new Date(choice.exportedAt).toLocaleString() : 'unknown'}</dd>
                <dt className="text-fg-muted">Stay signed in</dt>
                <dd>{pluralize(choice.keptSignedIn, 'account')} already on this computer</dd>
                <dt className="text-fg-muted">Bookmarks</dt>
                <dd>
                  {choice.bookmarks === 0
                    ? 'none'
                    : `${pluralize(choice.bookmarks, 'bookmark or folder', 'bookmarks and folders')}, added ${
                        choice.bookmarksTo === 'bar' ? 'to the bookmarks bar' : 'in a new folder “Imported”'
                      }`}
                </dd>
                <dt className="text-fg-muted">Open tabs</dt>
                <dd>
                  {pluralize(choice.tabs, 'tab')} for accounts new on this computer
                  {choice.tabsKept > 0 ? `; tabs of ${pluralize(choice.tabsKept, 'account')} already here stay as they are` : ''}
                </dd>
                <dt className="text-fg-muted">Website permissions</dt>
                <dd>{choice.permissions === 0 ? 'none' : pluralize(choice.permissions, 'answer')}</dd>
              </dl>
              {choice.warnings.length > 0 && <Messages tone="warning" items={choice.warnings} />}
              {choice.permissions > 0 && (
                <label className="flex items-center gap-2 pt-2 text-label text-fg-muted">
                  <input type="checkbox" checked={restorePermissions} onChange={(event) => setRestorePermissions(event.target.checked)} />
                  Restore website permissions (camera, microphone, location, notifications… as allowed or blocked in the file)
                </label>
              )}
              {choice.passwords !== null && (
                <div className="grid max-w-sm gap-2 pt-2">
                  {!skipPasswords && (
                    <>
                      <Label htmlFor="import-password">File password</Label>
                      <Input
                        id="import-password"
                        type="password"
                        autoComplete="off"
                        value={filePassword}
                        onChange={(event) => {
                          setFilePassword(event.target.value)
                          setImportError(null)
                        }}
                      />
                    </>
                  )}
                  <label className="flex items-center gap-2 text-label text-fg-muted">
                    <input type="checkbox" checked={skipPasswords} onChange={(event) => setSkipPasswords(event.target.checked)} />
                    Import without the saved passwords
                  </label>
                </div>
              )}
              {importError && (
                <p className="pt-2 text-label text-unread" role="alert" data-testid="import-error">
                  {importError}
                </p>
              )}
              <div className="flex gap-2 pt-3">
                <Button onClick={() => setConfirming(true)} disabled={busy || (needsPassword && filePassword.length === 0)}>
                  Replace current configuration…
                </Button>
                <Button variant="ghost" onClick={() => setChoice(null)}>
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <>
              <Messages tone="error" items={choice.errors} />
              <div className="pt-3">
                <Button variant="ghost" onClick={() => setChoice(null)}>
                  Close
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      <ExportDialog open={exporting} onOpenChange={setExporting} />

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-heading">Replace your current configuration?</AlertDialogTitle>
            <AlertDialogDescription className="text-ui text-fg-muted" asChild>
              <ul className="flex list-disc flex-col gap-1.5 pl-4">
                <li>
                  Your {pluralize(groups.length, 'group')} and {pluralize(accounts.length, 'account')} are replaced by the{' '}
                  {choice?.status === 'ready' ? pluralize(choice.accounts, 'account') : ''} in the file.
                </li>
                {choice?.status === 'ready' && choice.removedAccounts.length > 0 && (
                  <li>
                    Removed together with their saved logins and passwords: <b className="text-fg">{choice.removedAccounts.join(', ')}</b>.
                  </li>
                )}
                {choice?.status === 'ready' && choice.passwords !== null && !skipPasswords && (
                  <li>Saved passwords from the file are added; passwords already saved on this computer are kept.</li>
                )}
                {choice?.status === 'ready' && choice.bookmarks > 0 && (
                  <li>
                    The file's bookmarks are added {choice.bookmarksTo === 'bar' ? 'to the bookmarks bar' : 'in a new folder “Imported”'};
                    your bookmarks are kept.
                  </li>
                )}
                {choice?.status === 'ready' && choice.permissions > 0 && restorePermissions && (
                  <li>Website permissions from the file are added; answers given on this computer are kept.</li>
                )}
                <li>A copy of your current data is saved in the backups folder first.</li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction data-testid="confirm-import" onClick={() => choice?.status === 'ready' && void applyImport(choice)}>
              Replace configuration
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
