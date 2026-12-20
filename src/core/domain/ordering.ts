import type { Account, AccountGroup, AccountId, GroupId } from './types'

/** Pure helpers for ordering and grouping; array order defines display order. */

export function moveItem<T>(items: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta
  if (index < 0 || target < 0 || target >= items.length) return [...items]
  const next = [...items]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

/** Moves an account up/down within its own group (skipping accounts of other groups). */
export function moveAccountWithinGroup(accounts: readonly Account[], accountId: AccountId, delta: -1 | 1): Account[] {
  const account = accounts.find((item) => item.id === accountId)
  if (!account) return [...accounts]
  const siblings = accounts.filter((item) => item.groupId === account.groupId)
  const position = siblings.findIndex((item) => item.id === accountId)
  const neighbour = siblings[position + delta]
  if (!neighbour) return [...accounts]
  const next = [...accounts]
  const a = next.findIndex((item) => item.id === accountId)
  const b = next.findIndex((item) => item.id === neighbour.id)
  ;[next[a], next[b]] = [next[b], next[a]]
  return next
}

/** Inserts an account directly after another one (in its group: directly below it); at the end if that one is gone. */
export function insertAccountAfter(accounts: readonly Account[], afterId: AccountId, account: Account): Account[] {
  const index = accounts.findIndex((item) => item.id === afterId)
  return index < 0 ? [...accounts, account] : [...accounts.slice(0, index + 1), account, ...accounts.slice(index + 1)]
}

/** Moves an account to another group, placing it last in that group. */
export function moveAccountToGroup(accounts: readonly Account[], accountId: AccountId, groupId: GroupId): Account[] {
  const account = accounts.find((item) => item.id === accountId)
  if (!account || account.groupId === groupId) return [...accounts]
  return [...accounts.filter((item) => item.id !== accountId), { ...account, groupId }]
}

export type DeleteGroupMode = { kind: 'move-accounts'; targetGroupId: GroupId } | { kind: 'delete-accounts' }

export function deleteGroup(
  groups: readonly AccountGroup[],
  accounts: readonly Account[],
  groupId: GroupId,
  mode: DeleteGroupMode,
): { groups: AccountGroup[]; accounts: Account[]; removedAccountIds: AccountId[] } {
  const remainingGroups = groups.filter((group) => group.id !== groupId)
  if (mode.kind === 'delete-accounts') {
    const removed = accounts.filter((account) => account.groupId === groupId).map((account) => account.id)
    return { groups: remainingGroups, accounts: accounts.filter((account) => account.groupId !== groupId), removedAccountIds: removed }
  }
  const moved = accounts.filter((account) => account.groupId === groupId).map((account) => ({ ...account, groupId: mode.targetGroupId }))
  return {
    groups: remainingGroups,
    accounts: [...accounts.filter((account) => account.groupId !== groupId), ...moved],
    removedAccountIds: [],
  }
}

let idCounter = 0
export function newId(prefix: string): string {
  idCounter += 1
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : String(Date.now())
  return `${prefix}-${random}${idCounter}`
}
