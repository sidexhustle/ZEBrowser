import type { Account, AccountSession } from './types'

function words(name: string): string[] {
  return name
    .normalize('NFC')
    .trim()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
}

/** First letters of the first two words, or the first letter of a single word. */
export function initialsFromName(name: string): string {
  const parts = words(name)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].charAt(0).toLocaleUpperCase()
  return (parts[0].charAt(0) + parts[1].charAt(0)).toLocaleUpperCase()
}

/** Avatar text candidates from most to least preferred, e.g. "SB" → "S1" → "Sh". */
function avatarCandidates(name: string): string[] {
  const parts = words(name)
  if (parts.length === 0) return ['?']
  const first = parts[0].charAt(0).toLocaleUpperCase()
  const last = parts[parts.length - 1]
  const candidates = [initialsFromName(name)]
  if (parts.length > 1) {
    candidates.push(first + (/^\p{N}+$/u.test(last) ? last.slice(0, 2) : last.charAt(0).toLocaleUpperCase()))
  }
  if (parts[0].length > 1) candidates.push(first + parts[0].charAt(1).toLocaleLowerCase())
  return [...new Set(candidates)]
}

/**
 * Avatar text for an account, distinct from its siblings (same group) where possible.
 * A custom text set by the user always wins.
 */
export function avatarText(account: Account, siblings: readonly Account[]): string {
  if (account.avatar.kind === 'initials' && account.avatar.text) return account.avatar.text
  const own = avatarCandidates(account.name)
  const others = siblings.filter((other) => other.id !== account.id).map((other) => avatarCandidates(other.name))
  for (let level = 0; level < own.length; level += 1) {
    const candidate = own[level]
    const taken = others.some((list) => list[0] === candidate || list[Math.min(level, list.length - 1)] === candidate)
    if (!taken) return candidate
  }
  return own[own.length - 1]
}

/**
 * Splits a name so that a short distinguishing suffix ("… 2", "… QA", "… (copy)") stays visible
 * when the rest is truncated: "Shop Crème Brûlée 2" → head "Shop Crème Brûlée", tail " 2".
 */
export function splitNameForTruncation(name: string): { head: string; tail: string } {
  const match = name.normalize('NFC').match(/^(.*\S)(\s+(?:\p{N}{1,4}|[\p{L}\p{M}\p{N}]{1,3}|\(copy(?:\s+\p{N}{1,4})?\)))$/iu)
  if (match && match[1].length > 6) return { head: match[1], tail: match[2] }
  return { head: name, tail: '' }
}

export type AudioIndicator = 'none' | 'playing'

export interface AccountIndicators {
  unread: number
  activity: boolean
  audio: AudioIndicator
  sleeping: boolean
  waking: boolean
  tabCount: number
}

export function accountIndicators(account: Account, session: AccountSession | undefined, notificationsEnabled = true): AccountIndicators {
  const silenced = !notificationsEnabled || account.notifications === 'off'
  return {
    unread: silenced ? 0 : (session?.unread ?? 0),
    activity: silenced ? false : (session?.activity ?? false),
    audio: session?.tabs.some((tab) => tab.audible) && !session.sleeping ? 'playing' : 'none',
    sleeping: session?.sleeping ?? false,
    waking: session?.waking ?? false,
    tabCount: session?.tabs.length ?? 0,
  }
}

/** Compact badge text for unread counts. */
export function formatCount(count: number): string {
  return count > 99 ? '99+' : String(count)
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}
