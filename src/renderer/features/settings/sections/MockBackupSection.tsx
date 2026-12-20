// Browser mock mode only: loaded through a dead branch, never part of the desktop bundle.
import { CircleAlert, CircleCheck, Download, FileUp } from 'lucide-react'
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
import { services } from '@/mocks/services'
import { createBackup, parseBackup, type BackupParseResult } from '@core/domain/backup'
import { pluralize } from '@core/domain/identity'
import { createDefaultWorkspace } from '@/mocks/datasets'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { SectionTitle, SettingGroup, SettingRow } from '../SettingRow'
import { Messages } from './BackupMessages'

/** Example files so the import preview and validation can be tried in the prototype. */
function sampleFile(kind: 'valid' | 'invalid' | 'newer'): { name: string; text: string } {
  const { groups, accounts, settings } = createDefaultWorkspace()
  if (kind === 'valid') {
    const config = {
      groups: groups.slice(0, 2),
      accounts: accounts.filter((account) => account.groupId !== 'g-other').slice(0, 9),
      settings,
    }
    return { name: 'sample-backup.json', text: JSON.stringify(createBackup(config, new Date(Date.UTC(2026, 11, 1))), null, 2) }
  }
  if (kind === 'newer') {
    return { name: 'from-newer-version.json', text: JSON.stringify({ ...createBackup({ groups, accounts, settings }), version: 3 }) }
  }
  const broken = accounts
    .slice(0, 3)
    .map((account, index) =>
      index === 1 ? { ...account, homeUrl: 'not a web address' } : index === 2 ? { ...account, groupId: 'g-missing' } : account,
    )
  return {
    name: 'damaged-backup.json',
    text: JSON.stringify({
      ...createBackup({ groups: groups.slice(0, 1), accounts: broken, settings }),
      config: { groups: groups.slice(0, 1), accounts: broken, settings, sessions: {} },
    }),
  }
}

export function MockBackupSection() {
  const groups = useWorkspace((state) => state.groups)
  const accounts = useWorkspace((state) => state.accounts)
  const settings = useWorkspace((state) => state.settings)
  const { toast, closeSettings } = useUi.getState()
  const [file, setFile] = useState<{ name: string; result: BackupParseResult } | null>(null)
  const [confirming, setConfirming] = useState(false)

  const exportConfig = async () => {
    const text = JSON.stringify(createBackup({ groups, accounts, settings }), null, 2)
    const date = new Date().toISOString().slice(0, 10)
    if (await services.files.saveText(`ze-browser-config-${date}.json`, text)) toast('Configuration exported', 'success')
  }

  const load = (picked: { name: string; text: string } | null) => {
    if (picked) setFile({ name: picked.name, result: parseBackup(picked.text) })
  }

  const result = file?.result
  return (
    <>
      <SectionTitle
        title="Backup and restore"
        description="A backup contains your groups, accounts (names, home pages, colours, avatars) and settings. Logins, cookies, passwords and history are never exported."
      />
      <SettingGroup>
        <SettingRow
          label="Export configuration"
          description={`${pluralize(groups.length, 'group')}, ${pluralize(accounts.length, 'account')} and your settings as a .json file.`}
        >
          <Button variant="outline" size="sm" onClick={exportConfig} disabled={accounts.length === 0}>
            <Download /> Export…
          </Button>
        </SettingRow>
        <SettingRow label="Import configuration" description="Choose a file; you see a preview before anything changes.">
          <Button variant="outline" size="sm" onClick={async () => load(await services.files.openText('.json,application/json'))}>
            <FileUp /> Choose file…
          </Button>
        </SettingRow>
        <SettingRow label="Try with example files" description="Prototype only.">
          <Button variant="ghost" size="sm" onClick={() => load(sampleFile('valid'))}>
            Valid
          </Button>
          <Button variant="ghost" size="sm" onClick={() => load(sampleFile('invalid'))}>
            Damaged
          </Button>
          <Button variant="ghost" size="sm" onClick={() => load(sampleFile('newer'))}>
            Newer version
          </Button>
        </SettingRow>
      </SettingGroup>

      {file && result && (
        <section className="rounded-lg border border-line bg-raised p-4" data-testid="import-preview" aria-live="polite">
          <div className="flex items-center gap-2 pb-3 text-title font-semibold">
            {result.ok ? <CircleCheck className="size-5 text-audio" /> : <CircleAlert className="size-5 text-unread" />}
            {result.ok ? 'Ready to import' : 'This file cannot be imported'}
            <span className="truncate text-label font-normal text-fg-subtle">{file.name}</span>
          </div>
          {result.ok ? (
            <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 pb-3 text-ui">
                <dt className="text-fg-muted">Groups</dt>
                <dd>{result.preview.groups}</dd>
                <dt className="text-fg-muted">Accounts</dt>
                <dd>{result.preview.accounts}</dd>
                <dt className="text-fg-muted">Exported</dt>
                <dd>{result.preview.exportedAt ? new Date(result.preview.exportedAt).toLocaleString() : 'unknown'}</dd>
              </dl>
              <ul className="flex flex-col gap-1 pb-3 text-label text-fg-muted">
                {result.config.groups.map((group) => (
                  <li key={group.id}>
                    <b className="font-semibold text-fg">{group.name}:</b>{' '}
                    {result.config.accounts
                      .filter((account) => account.groupId === group.id)
                      .map((account) => account.name)
                      .join(', ') || 'empty'}
                  </li>
                ))}
              </ul>
              {result.warnings.length > 0 && <Messages tone="warning" items={result.warnings} />}
              <div className="flex gap-2 pt-2">
                <Button onClick={() => setConfirming(true)}>Replace current configuration…</Button>
                <Button variant="ghost" onClick={() => setFile(null)}>
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <>
              <Messages tone="error" items={result.errors} />
              <div className="pt-3">
                <Button variant="ghost" onClick={() => setFile(null)}>
                  Close
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-heading">Replace your current configuration?</AlertDialogTitle>
            <AlertDialogDescription className="text-ui text-fg-muted" asChild>
              <ul className="flex list-disc flex-col gap-1.5 pl-4">
                <li>
                  Your {pluralize(groups.length, 'group')} and {pluralize(accounts.length, 'account')} are replaced by the{' '}
                  {result?.ok ? pluralize(result.preview.accounts, 'account') : ''} in the file.
                </li>
                <li>Login sessions of accounts that are not in the file will be deleted.</li>
                <li>Tip: export your current configuration first if you may want it back.</li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              data-testid="confirm-import"
              onClick={() => {
                if (!result?.ok) return
                useWorkspace.getState().importConfig(result.config)
                setFile(null)
                closeSettings()
                toast(`Imported ${pluralize(result.preview.accounts, 'account')}`, 'success')
              }}
            >
              Replace configuration
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
