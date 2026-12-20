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
import { accountSite } from '@core/domain/sites'
import { useAccount } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'

export function DeleteAccountDialog() {
  const accountId = useUi((state) => state.deleteAccountId)
  const account = useAccount(accountId)
  const { setDeleteAccount, toast } = useUi.getState()
  if (!account) return null
  return (
    <AlertDialog open onOpenChange={(open) => !open && setDeleteAccount(null)}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-heading">Delete “{account.name}”?</AlertDialogTitle>
          <AlertDialogDescription className="text-ui text-fg-muted" asChild>
            <div className="flex flex-col gap-2">
              <p>
                This removes the {accountSite(account).name} account from ZE Browser and deletes its local login session, cookies and open
                tabs.
              </p>
              <p>Your account on the website itself is not deleted — you can add it again and sign in.</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            data-testid="confirm-delete-account"
            onClick={() => {
              useWorkspace.getState().deleteAccount(account.id)
              setDeleteAccount(null)
              toast(`Deleted ${account.name}`)
            }}
          >
            Delete account
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
