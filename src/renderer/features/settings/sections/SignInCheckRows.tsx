import { RefreshCw, SearchCheck, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { pluralize } from '@core/domain/identity'
import type { SignInResult } from '@core/domain/sign-in'
import { accountSite } from '@core/domain/sites'
import type { Account } from '@core/domain/types'
import type { CommandName, CommandPayload } from '@core/ipc/contract'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { bridge } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { useAvatarTexts } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { SettingGroup, SettingRow } from '../SettingRow'

async function send<C extends CommandName>(command: C, payload: CommandPayload<C>): Promise<boolean> {
  try {
    await bridge?.invoke(command, payload)
    return true
  } catch (error) {
    useUi.getState().toast(error instanceof Error ? error.message : String(error), 'error')
    return false
  }
}

/** Lists the accounts that are not signed in, when the user asks (desktop app). */
export function SignInCheckRows() {
  const accounts = useWorkspace((state) => state.accounts)
  const check = useBrowserState((state) => state.signInCheck)
  const avatarTexts = useAvatarTexts()
  const running = check.status === 'running'

  const open = async (accountId: string) => {
    const { hasUnsavedChanges, toast, closeSettings } = useUi.getState()
    if (hasUnsavedChanges) toast('Save or cancel the changes to the account you are editing first.', 'error')
    else if (await send('signin:open', { accountId })) closeSettings()
  }

  const withAccount = (status: SignInResult['status']) =>
    check.results.flatMap((result) => {
      const account = accounts.find((item) => item.id === result.accountId)
      return account && result.status === status ? [{ result, account }] : []
    })
  const signedOut = withAccount('signed-out')
  const unknown = withAccount('unknown')
  const quiet = withAccount('no-request').length
  const notChecked = accounts.length - signedOut.length - unknown.length - quiet

  const row = (account: Account, description: string) => (
    <SettingRow
      key={account.id}
      label={
        <span className="flex items-center gap-2 pb-1" style={{ '--avatar-ring': 'var(--raised)' } as React.CSSProperties}>
          <AccountAvatar account={account} text={avatarTexts.get(account.id) ?? ''} size={20} />
          <span className="truncate">{account.name}</span>
          <span className="shrink-0 text-label text-fg-subtle">{accountSite(account).name}</span>
        </span>
      }
      description={description}
    >
      <Button
        variant="ghost"
        size="sm"
        disabled={running}
        aria-label={`Check ${account.name} again`}
        onClick={() => void send('signin:check', { accountId: account.id })}
      >
        <RefreshCw /> Check again
      </Button>
      <Button size="sm" variant="outline" aria-label={`Open ${account.name}`} onClick={() => void open(account.id)}>
        Open
      </Button>
    </SettingRow>
  )

  const summary = [
    `${pluralize(signedOut.length, 'account')} not signed in`,
    unknown.length > 0 && `${unknown.length} could not be checked`,
    quiet > 0 && `${quiet} did not ask to sign in`,
    notChecked > 0 && `${notChecked} not checked`,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div data-testid="sign-in-check">
      <SettingGroup title="Accounts not signed in">
        <SettingRow
          label="Find accounts that are not signed in"
          description="Looks at the website of every account in the background and lists those that ask you to sign in. Sleeping accounts stay asleep."
        >
          {running ? (
            <Button variant="outline" size="sm" onClick={() => void send('signin:stop', {})}>
              <Square /> Stop
            </Button>
          ) : (
            <Button size="sm" disabled={accounts.length === 0} onClick={() => void send('signin:check', {})}>
              <SearchCheck /> Show accounts not signed in
            </Button>
          )}
        </SettingRow>
        {check.status !== 'idle' && (
          <div className="px-4 py-2.5 text-label text-fg-muted" role="status" data-testid="sign-in-summary">
            {running
              ? `Checking… ${check.checked} of ${check.total}`
              : `${check.status === 'stopped' ? 'Stopped' : 'Checked'} at ${new Date(check.finishedAt ?? 0).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: ${summary}`}
          </div>
        )}
        {signedOut.length > 0 && (
          <div className="divide-y divide-line" role="group" aria-label="Not signed in">
            {signedOut.map(({ account }) => row(account, 'Not signed in'))}
          </div>
        )}
        {unknown.length > 0 && (
          <div className="divide-y divide-line" role="group" aria-label="Could not be checked">
            {unknown.map(({ account, result }) =>
              row(account, `Could not be checked. ${result.status === 'unknown' ? result.reason : ''}`.trim()),
            )}
          </div>
        )}
      </SettingGroup>
    </div>
  )
}
