import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { pluralize } from '@core/domain/identity'
import { IconButton } from '@/features/browser/IconButton'
import { useGroupedAccounts } from '@/state/selectors'
import { useUi } from '@/state/ui-store'
import { useWorkspace } from '@/state/workspace-store'
import { SectionTitle } from '../SettingRow'

/** Account groups: add, rename, reorder and delete (with explained consequences). */
export function GroupsSection() {
  const grouped = useGroupedAccounts()
  const { addGroup, renameGroup, moveGroup } = useWorkspace.getState()
  const { setDeleteGroup, toast } = useUi.getState()
  const [name, setName] = useState('')

  return (
    <>
      <SectionTitle
        title="Account groups"
        description="Groups organise the sidebar. They never hide accounts: every account in an expanded group is one click away."
      />
      <form
        className="flex gap-2 pb-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) return
          addGroup(name)
          toast(`Added group ${name.trim()}`, 'success')
          setName('')
        }}
      >
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="New group name"
          aria-label="New group name"
          className="max-w-xs"
        />
        <Button type="submit" size="sm" disabled={!name.trim()}>
          <Plus /> Add group
        </Button>
      </form>
      <div className="divide-y divide-line rounded-lg border border-line bg-raised">
        {grouped.length === 0 && <div className="px-4 py-3 text-label text-fg-subtle">No groups yet.</div>}
        {grouped.map(({ group, accounts }, index) => (
          <div key={group.id} className="flex items-center gap-2 px-3 py-2" data-testid={`group-row-${group.id}`}>
            <Input
              defaultValue={group.name}
              aria-label={`Name of group ${group.name}`}
              className="h-7 max-w-64 border-transparent bg-transparent hover:border-line focus-visible:border-ring"
              onBlur={(event) => renameGroup(group.id, event.currentTarget.value)}
              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
            />
            <span className="flex-1 text-label text-fg-subtle">{pluralize(accounts.length, 'account')}</span>
            <IconButton label={`Move ${group.name} up`} size="icon-sm" disabled={index === 0} onClick={() => moveGroup(group.id, -1)}>
              <ArrowUp className="size-3.5" />
            </IconButton>
            <IconButton
              label={`Move ${group.name} down`}
              size="icon-sm"
              disabled={index === grouped.length - 1}
              onClick={() => moveGroup(group.id, 1)}
            >
              <ArrowDown className="size-3.5" />
            </IconButton>
            <IconButton
              label={`Delete ${group.name}`}
              size="icon-sm"
              onClick={() => setDeleteGroup(group.id)}
              className="hover:text-unread"
            >
              <Trash2 className="size-3.5" />
            </IconButton>
          </div>
        ))}
      </div>
    </>
  )
}
