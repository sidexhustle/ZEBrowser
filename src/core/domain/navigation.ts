/**
 * Normalises what the user typed into the address field.
 * Returns null when it is neither a URL nor a host name (shown as "invalid address").
 */
export function normalizeUrl(input: string): string | null {
  const text = input.trim()
  if (!text || /\s/u.test(text)) return null
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//iu.test(text) ? text : `https://${text}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null
    return url.toString()
  } catch {
    return null
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./u, '')
  } catch {
    return url
  }
}

/** Schemes a web page may navigate to inside the app; everything else needs the user's confirmation. */
export function isWebUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

/** Origin shown to the user in prompts (e.g. "https://www.facebook.com"); falls back to the raw text. */
export function originOf(url: string): string {
  try {
    const parsed = new URL(url)
    return parsed.origin === 'null' ? `${parsed.protocol}` : parsed.origin
  } catch {
    return url
  }
}
