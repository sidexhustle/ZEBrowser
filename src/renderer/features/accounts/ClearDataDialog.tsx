import { Eraser, LogOut } from 'lucide-react'
import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { accountSite } from '@core/domain/sites'
import type { ClearDataScope } from '@core/domain/types'
import { useAccount } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'

/** Clear one account's website data: the cache only, or everything (signs the account out). */
export function ClearDataDialog() {
  const accountId = useUi((state) => state.clearDataAccountId)
  const account = useAccount(accountId)
  const { setClearDataAccount, toast } = useUi.getState()
  const [busy, setBusy] = useState(false)
  if (!account) return null

  const clear = async (scope: ClearDataScope) => {
    setBusy(true)
    const done = await useWorkspace.getState().clearAccountData(account.id, scope)
    setBusy(false)
    if (!done) return
    setClearDataAccount(null)
    toast(scope === 'cache' ? `Cleared the cache of ${account.name}` : `Signed ${account.name} out and cleared its website data`, 'success')
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && !busy && setClearDataAccount(null)}>
      <AlertDialogContent className="sm:max-w-md" data-testid="clear-data-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-heading">Clear website data of “{account.name}”?</AlertDialogTitle>
          <AlertDialogDescription className="text-ui text-fg-muted" asChild>
            <div className="flex flex-col gap-2">
              <p>
                Only this {accountSite(account).name} account is affected. Its name, group, tabs, settings, remembered website permissions
                and saved passwords are kept; other accounts are not changed.
              </p>
              <ul className="flex list-disc flex-col gap-1 pl-4">
                <li>
                  <b className="font-semibold text-fg">Clear cache</b> removes stored images and files. You stay signed in.
                </li>
                <li>
                  <b className="font-semibold text-fg">Sign out and clear everything</b> also removes cookies and website storage, so you
                  must sign in again (a saved password can be filled with the key in the toolbar). Open pages reload.
                </li>
              </ul>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button variant="outline" disabled={busy} onClick={() => void clear('cache')} data-testid="clear-cache">
            <Eraser /> Clear cache
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => void clear('everything')} data-testid="clear-everything">
            <LogOut /> Sign out and clear everything
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
