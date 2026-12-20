import { hostOf } from '@core/domain/navigation'
import { detectSiteId, getSite } from '@core/domain/sites'

/** Titles of well-known mock pages; other URLs get a title derived from their path. */
const KNOWN_TITLES: Record<string, string> = {
  'facebook.com/': 'Facebook',
  'facebook.com/marketplace/': 'Marketplace',
  'facebook.com/messages/t/': 'Messenger',
  'facebook.com/groups/city-devs/': 'City Developers | Group',
  'facebook.com/notifications/': 'Notifications',
  'facebook.com/watch/': 'Watch',
  'facebook.com/gaming/live/': 'Gaming · Live stream',
  'facebook.com/friends/': 'Friends',
  'facebook.com/memories/': 'Memories',
  'facebook.com/saved/': 'Saved items',
  'reddit.com/': 'Reddit',
  'reddit.com/new/': 'New posts',
  'reddit.com/search/': 'Search',
  'instagram.com/': 'Instagram',
  'instagram.com/direct/inbox/': 'Inbox • Direct',
  'instagram.com/explore/': 'Explore',
  'linkedin.com/feed/': 'Feed | LinkedIn',
  'linkedin.com/jobs/': 'Jobs | LinkedIn',
}

/** Paths that render audio-playing mock pages (live streams, music threads). */
const AUDIBLE_PATTERN = /\/(live|watch\/live|r\/listentothis)/u

export function titleForUrl(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }
  const host = hostOf(url)
  const known = KNOWN_TITLES[`${host}${parsed.pathname}`]
  if (known) return known
  const site = getSite(detectSiteId(url))
  const segment = parsed.pathname.split('/').filter(Boolean).pop()
  if (!segment) return site.name
  const words = decodeURIComponent(segment)
    .replace(/\.\d+$/u, '')
    .replace(/[-_]+/gu, ' ')
    .trim()
  const label = words.charAt(0).toLocaleUpperCase() + words.slice(1)
  return `${label} | ${site.name}`
}

export function isAudibleUrl(url: string): boolean {
  return AUDIBLE_PATTERN.test(url)
}

/** Demo hosts that simulate failures. */
export const UNAVAILABLE_HOST = 'unavailable.example'
export const CRASH_HOST = 'crash.example'
