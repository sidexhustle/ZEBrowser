import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ACCOUNT_COLORS } from '@core/domain/types'
import { useAccount } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { draftFromAccount, emptyDraft } from './account-draft'
import { AccountForm } from './AccountForm'

/** Add / edit account dialog (opened from the sidebar, menus and the welcome screen). */
export function AccountDialog() {
  const dialog = useUi((state) => state.accountDialog)
  const editing = useAccount(dialog?.mode === 'edit' ? dialog.accountId : null)
  const groups = useWorkspace((state) => state.groups)
  const accountCount = useWorkspace((state) => state.accounts.length)
  const { setAccountDialog, toast } = useUi.getState()
  const { addAccount, updateAccount } = useWorkspace.getState()
  const close = () => setAccountDialog(null)
  if (!dialog) return null

  const isEdit = dialog.mode === 'edit'
  if (isEdit && !editing) return null
  const initial =
    isEdit && editing
      ? draftFromAccount(editing)
      : emptyDraft(
          dialog.mode === 'create' ? (dialog.groupId ?? groups[0]?.id ?? '') : '',
          ACCOUNT_COLORS[(accountCount * 5) % ACCOUNT_COLORS.length],
        )

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-3xl" aria-describedby="account-dialog-description">
        <DialogHeader>
          <DialogTitle className="text-heading">
            {isEdit ? `Edit ${editing?.name}` : accountCount === 0 ? 'Add your first account' : 'Add account'}
          </DialogTitle>
          <DialogDescription id="account-dialog-description" className="text-ui text-fg-muted">
            {isEdit
              ? 'Changes apply immediately after saving. The login session of this account is not affected.'
              : 'Each account opens in its own isolated session, so you can sign in to the same website several times.'}
          </DialogDescription>
        </DialogHeader>
        <AccountForm
          key={isEdit ? editing?.id : 'new'}
          initial={initial}
          accountId={editing?.id}
          submitLabel={isEdit ? 'Save' : 'Add account'}
          onCancel={close}
          onSubmit={(draft) => {
            if (isEdit && editing) {
              updateAccount(editing.id, draft)
              toast(`Saved ${draft.name}`, 'success')
            } else {
              addAccount(draft)
              toast(`Added ${draft.name} — sign in on its home page`, 'success')
            }
            close()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
