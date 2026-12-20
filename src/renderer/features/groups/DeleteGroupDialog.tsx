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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { pluralize } from '@core/domain/identity'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'

/** Deleting a group explains what happens to its accounts: move them, or delete them too. */
export function DeleteGroupDialog() {
  const groupId = useUi((state) => state.deleteGroupId)
  const groups = useWorkspace((state) => state.groups)
  const accounts = useWorkspace((state) => state.accounts)
  const group = groups.find((item) => item.id === groupId)
  const others = groups.filter((item) => item.id !== groupId)
  const members = accounts.filter((account) => account.groupId === groupId)
  const [choice, setChoice] = useState<string>('')
  const { setDeleteGroup, toast } = useUi.getState()
  if (!group) return null

  const target = choice || others[0]?.id || 'delete'
  const deletesAccounts = target === 'delete'

  return (
    <AlertDialog open onOpenChange={(open) => !open && (setDeleteGroup(null), setChoice(''))}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-heading">Delete group “{group.name}”?</AlertDialogTitle>
          <AlertDialogDescription className="text-ui text-fg-muted" asChild>
            <div className="flex flex-col gap-3">
              {members.length === 0 ? (
                <p>The group is empty. No accounts are affected.</p>
              ) : (
                <>
                  <p>
                    The group contains {pluralize(members.length, 'account')}:{' '}
                    {members
                      .slice(0, 4)
                      .map((account) => account.name)
                      .join(', ')}
                    {members.length > 4 ? '…' : ''}. What should happen to them?
                  </p>
                  <Select value={target} onValueChange={setChoice}>
                    <SelectTrigger className="w-full" aria-label="What happens to the accounts">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {others.map((other) => (
                        <SelectItem key={other.id} value={other.id}>
                          Move them to “{other.name}”
                        </SelectItem>
                      ))}
                      <SelectItem value="delete">Delete them and their login sessions</SelectItem>
                    </SelectContent>
                  </Select>
                  {deletesAccounts && (
                    <p className="text-unread">Their local login sessions, cookies and tabs will be deleted. This cannot be undone.</p>
                  )}
                </>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            data-testid="confirm-delete-group"
            onClick={() => {
              useWorkspace
                .getState()
                .deleteGroup(
                  group.id,
                  deletesAccounts || members.length === 0 ? { kind: 'delete-accounts' } : { kind: 'move-accounts', targetGroupId: target },
                )
              setDeleteGroup(null)
              setChoice('')
              toast(`Deleted group ${group.name}`)
            }}
          >
            {deletesAccounts && members.length ? 'Delete group and accounts' : 'Delete group'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
