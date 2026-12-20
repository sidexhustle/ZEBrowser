import { ACCOUNT_COLORS, ACCOUNT_NAME_MAX, type Account, type AccountColor, type AccountId } from './types'

/** " (copy)" or " (copy 2)" at the end of the name of a duplicated account. */
export const COPY_SUFFIX = /\s+\(copy(?:\s+\p{N}{1,4})?\)$/iu

/** At most `max` UTF-16 units of `text` (the unit names are measured in), never half a character. */
function shorten(text: string, max: number): string {
  let result = ''
  for (const char of text) {
    if (result.length + char.length > max) break
    result += char
  }
  return result
}

/**
 * Name of a copy: "Shop" → "Shop (copy)", or "Shop (copy 2)", "Shop (copy 3)" … when that name is
 * taken; a copy of "Shop (copy)" is numbered the same way. The base name is shortened so the
 * result fits the account form's limit.
 */
export function copyName(name: string, takenNames: readonly string[], max = ACCOUNT_NAME_MAX): string {
  const trimmed = name.trim()
  const base = trimmed.replace(COPY_SUFFIX, '') || trimmed
  const taken = new Set(takenNames.map((item) => item.trim().toLocaleLowerCase()))
  for (let number = 1; ; number += 1) {
    const suffix = number === 1 ? ' (copy)' : ` (copy ${number})`
    const candidate = `${shorten(base, max - suffix.length).trimEnd()}${suffix}`.trim()
    if (!taken.has(candidate.toLocaleLowerCase())) return candidate
  }
}

/** The first colour after `color` that is not in `used`; when every colour is used, simply the next one. */
export function nextFreeColor(color: AccountColor, used: readonly AccountColor[]): AccountColor {
  const start = ACCOUNT_COLORS.indexOf(color)
  const following = ACCOUNT_COLORS.map((_, step) => ACCOUNT_COLORS[(start + 1 + step) % ACCOUNT_COLORS.length]).filter(
    (candidate) => candidate !== color,
  )
  return following.find((candidate) => !used.includes(candidate)) ?? following[0]
}

/**
 * The copy of an account: the same website, group, picture, website icon and options, with a name
 * and a colour of its own (the next colour its group does not use). Its login data, saved
 * passwords and tabs are not part of an account and start empty.
 */
export function accountCopy(original: Account, accounts: readonly Account[], id: AccountId): Account {
  const groupColors = accounts.filter((account) => account.groupId === original.groupId).map((account) => account.color)
  return {
    ...original,
    avatar: { ...original.avatar },
    id,
    name: copyName(
      original.name,
      accounts.map((account) => account.name),
    ),
    color: nextFreeColor(original.color, groupColors),
  }
}
