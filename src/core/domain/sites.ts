import { hostOf } from './navigation'
import type { Account, SiteId, SiteProfile } from './types'

/**
 * Known websites (plain-text names and generic icons only — no brand assets). In the
 * desktop app the real favicon is shown at runtime; the template selects the mock page
 * used by the prototype.
 */
export const SITES: Record<SiteId, SiteProfile> = {
  facebook: { id: 'facebook', name: 'Facebook', domain: 'facebook.com', icon: 'users', color: 'blue', template: 'social' },
  reddit: { id: 'reddit', name: 'Reddit', domain: 'reddit.com', icon: 'messages', color: 'orange', template: 'forum' },
  instagram: { id: 'instagram', name: 'Instagram', domain: 'instagram.com', icon: 'camera', color: 'pink', template: 'gallery' },
  linkedin: { id: 'linkedin', name: 'LinkedIn', domain: 'linkedin.com', icon: 'briefcase', color: 'indigo', template: 'professional' },
  ebay: { id: 'ebay', name: 'eBay', domain: 'ebay.com', icon: 'shopping', color: 'amber', template: 'gallery' },
  x: { id: 'x', name: 'X', domain: 'x.com', icon: 'newspaper', color: 'slate', template: 'social' },
}

/**
 * The site id of a stored account: its saved id while that website is still known, otherwise the
 * id its address gets today. Accounts saved while a website was on the list of known sites keep
 * working when it is removed from the list (they then show their address).
 */
export function currentSiteId(siteId: SiteId, homeUrl: string): SiteId {
  return siteId.startsWith('custom:') || Object.hasOwn(SITES, siteId) ? siteId : detectSiteId(homeUrl)
}

/** Site id for a URL: a known site when the host matches, otherwise "custom:<host>". */
export function detectSiteId(url: string): SiteId {
  const host = hostOf(url)
  const known = Object.values(SITES).find((site) => host === site.domain || host.endsWith(`.${site.domain}`))
  return known ? known.id : `custom:${host}`
}

export function getSite(siteId: SiteId): SiteProfile {
  const known = Object.hasOwn(SITES, siteId) ? SITES[siteId] : undefined
  if (known) return known
  const host = siteId.startsWith('custom:') ? siteId.slice(7) : siteId
  return { id: siteId, name: host, domain: host, icon: 'globe', color: 'slate', template: 'generic' }
}

/** Site profile as shown for an account (the user may pick a different icon). */
export function accountSite(account: Pick<Account, 'siteId' | 'icon'>): SiteProfile {
  const site = getSite(account.siteId)
  return account.icon ? { ...site, icon: account.icon } : site
}
