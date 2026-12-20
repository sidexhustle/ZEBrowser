import { session, type Session } from 'electron'
import { isTrustedUpdateUrl, LATEST_RELEASE_API_URL } from '@core/domain/releases'

export class UpdateError extends Error {}
export const LATEST_RELEASE_URL = LATEST_RELEASE_API_URL
/** A connection that fails before any response (e.g. a network change) is retried once after this delay. */
const RETRY_DELAY_MS = 500
const UNTRUSTED = 'GitHub redirected the update to an untrusted source.'

/**
 * Fixed GitHub endpoints. Update requests run in a dedicated in-memory session (no cookies, no
 * account data, no cache) whose request filter admits only trusted release addresses — for the
 * first request and for every redirect hop (GitHub serves downloads through a CDN redirect).
 * Test routing (loopback only) never changes metadata validation.
 */
export class GitHubUpdateSource {
  private readonly testOrigin: string | null
  private updates: Session | null = null
  /** An address refused by the request filter during the current request. */
  private refused: string | null = null

  constructor(testServer?: string) {
    if (testServer) {
      const url = new URL(testServer)
      if (
        !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
        url.protocol !== 'http:' ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash
      ) {
        throw new UpdateError('The update test server must be a loopback HTTP origin.')
      }
      this.testOrigin = url.origin
    } else this.testOrigin = null
  }

  async request(address: string, signal: AbortSignal): Promise<Response> {
    const logical = new URL(address)
    if (!isTrustedUpdateUrl(logical)) throw new UpdateError(UNTRUSTED)
    const actual = this.testOrigin ? `${this.testOrigin}${logical.pathname}${logical.search}` : logical.toString()
    const accept = logical.hostname === 'api.github.com' ? 'application/vnd.github+json' : 'application/octet-stream'
    // The request filter is the only check of redirect targets: Electron's session fetch does not
    // report the final address (`response.url` is always empty).
    return this.fetchOnce(actual, accept, signal)
  }

  /** Whether a request address may be contacted (only the loopback test origin in tests). */
  private admits(address: string): boolean {
    try {
      const url = new URL(address)
      return this.testOrigin ? url.origin === this.testOrigin : isTrustedUpdateUrl(url)
    } catch {
      return false
    }
  }

  private session(): Session {
    if (!this.updates) {
      const updates = session.fromPartition('ze-updates', { cache: false })
      updates.webRequest.onBeforeRequest((details, callback) => {
        const allowed = this.admits(details.url)
        if (!allowed) this.refused = details.url
        callback({ cancel: !allowed })
      })
      this.updates = updates
    }
    return this.updates
  }

  /**
   * One GET request, following redirects through the filtered session. Requests are idempotent,
   * so a failure before any response (connection reset, network change) is retried once — like
   * browsers do — unless the user's request was aborted or the filter refused an address.
   */
  private async fetchOnce(actual: string, accept: string, signal: AbortSignal): Promise<Response> {
    const updates = this.session()
    const init: RequestInit = { signal, redirect: 'follow', credentials: 'omit', headers: { 'User-Agent': 'ZE-Browser', Accept: accept } }
    this.refused = null
    try {
      return await updates.fetch(actual, init)
    } catch (error) {
      if (this.refused) throw new UpdateError(UNTRUSTED)
      if (signal.aborted) throw error
      await new Promise((done) => setTimeout(done, RETRY_DELAY_MS))
      try {
        return await updates.fetch(actual, init)
      } catch (retryError) {
        if (this.refused) throw new UpdateError(UNTRUSTED)
        throw retryError
      }
    }
  }
}
