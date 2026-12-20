import type { AccountId } from '@core/domain/types'
import type { MemoryUsage } from '@core/ipc/contract'

/** One operating-system process of the app with its memory in kilobytes. */
export interface ProcessMemory {
  pid: number
  kilobytes: number
}

/** A process that renders pages or frames of an account. */
export interface AccountProcess {
  accountId: AccountId
  pid: number
}

const megabytes = (kilobytes: number) => Math.round(kilobytes / 1024)

/**
 * Memory per awake account: the processes that render its pages, popups and their frames.
 * Accounts never share these processes (each has its own browser session); everything else — the
 * app's interface, GPU, network and helper processes — is reported as shared.
 */
export function memoryUsage(processes: readonly ProcessMemory[], owners: readonly AccountProcess[]): MemoryUsage {
  const memory = new Map(processes.map((process) => [process.pid, process.kilobytes]))
  const ownerOf = new Map<number, AccountId>()
  for (const { accountId, pid } of owners) if (memory.has(pid) && !ownerOf.has(pid)) ownerOf.set(pid, accountId)
  const perAccount = new Map<AccountId, { kilobytes: number; processes: number }>()
  for (const [pid, accountId] of ownerOf) {
    const entry = perAccount.get(accountId) ?? { kilobytes: 0, processes: 0 }
    entry.kilobytes += memory.get(pid) ?? 0
    entry.processes += 1
    perAccount.set(accountId, entry)
  }
  const total = processes.reduce((sum, process) => sum + process.kilobytes, 0)
  const owned = [...perAccount.values()].reduce((sum, entry) => sum + entry.kilobytes, 0)
  return {
    accounts: [...perAccount]
      .map(([accountId, entry]) => ({ accountId, megabytes: megabytes(entry.kilobytes), processes: entry.processes }))
      .sort((a, b) => b.megabytes - a.megabytes || a.accountId.localeCompare(b.accountId)),
    sharedMegabytes: megabytes(total - owned),
    totalMegabytes: megabytes(total),
  }
}
