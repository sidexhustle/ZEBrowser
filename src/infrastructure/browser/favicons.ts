import type { Session } from 'electron'
import { isWebUrl } from '@core/domain/navigation'

const MAX_BYTES = 64 * 1024

/**
 * Loads a website icon through the account's own session (so no other session or the app UI
 * contacts the website) and returns it as a data: URL the UI can show without network access.
 */
export async function fetchFavicon(ses: Session, url: string): Promise<string | null> {
  if (url.startsWith('data:image/')) return url.length <= MAX_BYTES * 1.4 ? url : null
  if (!isWebUrl(url)) return null
  try {
    const response = await ses.fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) return null
    const type = (response.headers.get('content-type') ?? 'image/x-icon').split(';')[0].trim()
    if (!type.startsWith('image/')) return null
    const body = Buffer.from(await response.arrayBuffer())
    if (body.length === 0 || body.length > MAX_BYTES) return null
    return `data:${type};base64,${body.toString('base64')}`
  } catch {
    return null
  }
}
