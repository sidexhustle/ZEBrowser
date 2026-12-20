import { Moon, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { pluralize } from '@core/domain/identity'
import { accountSite } from '@core/domain/sites'
import type { MemoryUsage } from '@core/ipc/contract'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { bridge } from '@/platform/bridge'
import { useAvatarTexts } from '@/state/selectors'
import { useWorkspace } from '@/state/workspace-store'
import { SettingGroup, SettingRow } from '../SettingRow'

const REFRESH_MS = 5000

/** Memory used by each awake account (desktop app), refreshed while the section is open. */
export function MemoryUsageRows() {
  const accounts = useWorkspace((state) => state.accounts)
  const activeAccountId = useWorkspace((state) => state.activeAccountId)
  const avatarTexts = useAvatarTexts()
  const [usage, setUsage] = useState<MemoryUsage | null>(null)
  const [failed, setFailed] = useState(false)

  const measure = useCallback(async () => {
    if (!bridge) return
    try {
      setUsage(await bridge.invoke('performance:memory', {}))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    // The first measurement runs right after the section is shown, then every few seconds.
    const first = window.setTimeout(() => void measure(), 0)
    const timer = window.setInterval(() => void measure(), REFRESH_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [measure])

  const rows = (usage?.accounts ?? []).flatMap((row) => {
    const account = accounts.find((item) => item.id === row.accountId)
    return account ? [{ ...row, account }] : []
  })

  return (
    <SettingGroup title="Memory use">
      <SettingRow
        label="Awake accounts use memory for their pages"
        description={
          failed ? 'Memory use could not be measured right now.' : 'Put accounts you do not need right now to sleep; they stay signed in.'
        }
      >
        <Button variant="ghost" size="sm" onClick={() => void measure()}>
          <RefreshCw /> Refresh
        </Button>
      </SettingRow>
      {usage && rows.length === 0 && <SettingRow label="No account is awake" />}
      {rows.map(({ account, megabytes, processes }) => (
        <SettingRow
          key={account.id}
          label={
            <span className="flex items-center gap-2" style={{ '--avatar-ring': 'var(--raised)' } as React.CSSProperties}>
              <AccountAvatar account={account} text={avatarTexts.get(account.id) ?? ''} size={20} />
              {account.name}
              <span className="text-label text-fg-subtle">{accountSite(account).name}</span>
            </span>
          }
          description={pluralize(processes, 'page process', 'page processes')}
        >
          <span className="w-20 text-right text-ui tabular-nums" data-testid={`memory-${account.id}`}>
            {megabytes.toLocaleString()} MB
          </span>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Put ${account.name} to sleep`}
            disabled={account.id === activeAccountId || account.neverSleep}
            onClick={() => {
              useWorkspace.getState().sleepAccount(account.id)
              window.setTimeout(() => void measure(), 300)
            }}
          >
            <Moon /> Sleep
          </Button>
        </SettingRow>
      ))}
      {usage && (
        <>
          <SettingRow label="ZE Browser itself" description="Interface, graphics, network and helper processes shared by all accounts.">
            <span className="w-20 text-right text-ui tabular-nums" data-testid="memory-shared">
              {usage.sharedMegabytes.toLocaleString()} MB
            </span>
          </SettingRow>
          <SettingRow label="Total">
            <span className="w-20 text-right text-ui font-semibold tabular-nums" data-testid="memory-total">
              {usage.totalMegabytes.toLocaleString()} MB
            </span>
          </SettingRow>
        </>
      )}
    </SettingGroup>
  )
}
