import { hostOf } from '@core/domain/navigation'
import { detectSiteId, getSite } from '@core/domain/sites'
import type { PageTemplate, SiteProfile } from '@core/domain/types'

/** Titles of well-known mock pages; other URLs get a title derived from their path. */
const KNOWN_TITLES: Record<string, string> = {
  'x.com/': 'Home',
  'x.com/marketplace/': 'Marketplace',
  'x.com/messages/t/': 'Messages',
  'x.com/groups/city-devs/': 'City Developers | Group',
  'x.com/notifications/': 'Notifications',
  'x.com/watch/': 'Watch',
  'x.com/gaming/live/': 'Gaming · Live stream',
  'x.com/friends/': 'Friends',
  'x.com/memories/': 'Memories',
  'x.com/saved/': 'Saved items',
  'forum.example/': 'Community forum',
  'forum.example/new/': 'New posts',
  'forum.example/search/': 'Search',
  'instagram.com/': 'Instagram',
  'instagram.com/direct/inbox/': 'Inbox • Direct',
  'instagram.com/explore/': 'Explore',
  'linkedin.com/feed/': 'Feed | LinkedIn',
  'linkedin.com/jobs/': 'Jobs | LinkedIn',
}

/** Paths that render audio-playing mock pages (live streams, music threads). */
const AUDIBLE_PATTERN = /\/(live|watch\/live|c\/music)/u

/** Demo websites on example domains that are shown with a matching mock page. */
const DEMO_TEMPLATES: Record<string, PageTemplate> = { 'forum.example': 'forum' }

export function templateFor(site: SiteProfile): PageTemplate {
  return DEMO_TEMPLATES[site.domain] ?? site.template
}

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
