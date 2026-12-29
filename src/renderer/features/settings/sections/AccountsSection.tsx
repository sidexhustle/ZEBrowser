import { ArrowDown, ArrowUp, Eraser, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { accountSite } from '@core/domain/sites'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { draftFromAccount } from '@/features/accounts/account-draft'
import { AccountForm } from '@/features/accounts/AccountForm'
import { IconButton } from '@/features/browser/IconButton'
import { isDesktop } from '@/platform/bridge'
import { useAvatarTexts, useGroupedAccounts } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { SectionTitle } from '../SettingRow'
import { SignInCheckRows } from './SignInCheckRows'

/** Manage accounts: order with up/down, edit inline (explicit Save), delete. */
export function AccountsSection() {
  const grouped = useGroupedAccounts()
  const avatarTexts = useAvatarTexts()
  const groups = useWorkspace((state) => state.groups)
  const hasAccounts = useWorkspace((state) => state.accounts.length > 0)
  const { moveAccount, updateAccount } = useWorkspace.getState()
  const { setAccountDialog, setDeleteAccount, setClearDataAccount, setUnsavedChanges, toast } = useUi.getState()
  const [editingId, setEditingId] = useState<string | null>(null)
  const confirmLeave = useUi((state) => state.hasUnsavedChanges)

  const startEdit = (accountId: string) => {
    if (confirmLeave) {
      toast('Save or cancel the changes to the account you are editing first.', 'error')
      return
    }
    setEditingId(accountId)
  }

  return (
    <>
      <SectionTitle title="Manage accounts" description="Change the order with the arrows; the sidebar follows the same order." />
      <div className="pb-4">
        <Button size="sm" onClick={() => setAccountDialog({ mode: 'create' })}>
          <Plus /> Add account
        </Button>
      </div>
      {isDesktop && hasAccounts && <SignInCheckRows />}
      {grouped.map(({ group, accounts }) => (
        <section key={group.id} className="pb-5">
          <h3 className="pb-2 text-label font-semibold tracking-wide text-fg-subtle uppercase">
            {group.name} <span className="font-normal">· {accounts.length}</span>
          </h3>
          <div
            className="divide-y divide-line rounded-lg border border-line bg-raised"
            style={{ '--avatar-ring': 'var(--raised)' } as React.CSSProperties}
          >
            {accounts.length === 0 && <div className="px-4 py-3 text-label text-fg-subtle">No accounts in this group.</div>}
            {accounts.map((account, index) => (
              <div key={account.id} data-testid={`manage-${account.id}`}>
                <div className="flex items-center gap-3 px-3 py-2">
                  <AccountAvatar account={account} text={avatarTexts.get(account.id) ?? ''} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-ui font-medium">{account.name}</div>
                    <div className="truncate text-label text-fg-subtle">
                      {accountSite(account).name} · {account.homeUrl}
                    </div>
                  </div>
                  <IconButton
                    label={`Move ${account.name} up`}
                    size="icon-sm"
                    disabled={index === 0}
                    onClick={() => moveAccount(account.id, -1)}
                  >
                    <ArrowUp className="size-3.5" />
                  </IconButton>
                  <IconButton
                    label={`Move ${account.name} down`}
                    size="icon-sm"
                    disabled={index === accounts.length - 1}
                    onClick={() => moveAccount(account.id, 1)}
                  >
                    <ArrowDown className="size-3.5" />
                  </IconButton>
                  <IconButton
                    label={`Edit ${account.name}`}
                    size="icon-sm"
                    onClick={() => (editingId === account.id ? !confirmLeave && setEditingId(null) : startEdit(account.id))}
                  >
                    <Pencil className="size-3.5" />
                  </IconButton>
                  <IconButton
                    label={`Clear website data of ${account.name}`}
                    size="icon-sm"
                    onClick={() => setClearDataAccount(account.id)}
                    disabled={editingId === account.id}
                  >
                    <Eraser className="size-3.5" />
                  </IconButton>
                  <IconButton
                    label={`Delete ${account.name}`}
                    size="icon-sm"
                    onClick={() => setDeleteAccount(account.id)}
                    disabled={editingId === account.id}
                    className="hover:text-unread"
                  >
                    <Trash2 className="size-3.5" />
                  </IconButton>
                </div>
                {editingId === account.id && (
                  <div className="border-t border-line bg-canvas px-4 py-4">
                    <AccountForm
                      key={account.id}
                      initial={draftFromAccount(account)}
                      accountId={account.id}
                      submitLabel="Save changes"
                      onDirtyChange={setUnsavedChanges}
                      onCancel={() => {
                        setUnsavedChanges(false)
                        setEditingId(null)
                      }}
                      onSubmit={(draft) => {
                        updateAccount(account.id, draft)
                        setUnsavedChanges(false)
                        setEditingId(null)
                        toast(`Saved ${draft.name}`, 'success')
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      {groups.length === 0 && <p className="text-ui text-fg-muted">No accounts yet.</p>}
    </>
  )
}
