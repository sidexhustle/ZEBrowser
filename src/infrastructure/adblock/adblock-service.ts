import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { net, type OnBeforeRequestListenerDetails, type Session } from 'electron'
import { adsAndTrackingLists, ENGINE_VERSION, fetchLists, fetchResources, FiltersEngine, Request } from '@ghostery/adblocker'
import type { AdblockState } from '@core/ipc/contract'
import type { Logger } from '../platform/logger'

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

type RequestType = Parameters<typeof Request.fromRawDetails>[0]['type']

/** Electron resource types → filter-list request types. */
const REQUEST_TYPES: Record<string, RequestType> = {
  mainFrame: 'main_frame',
  subFrame: 'sub_frame',
  stylesheet: 'stylesheet',
  script: 'script',
  image: 'image',
  font: 'font',
  object: 'object',
  xhr: 'xmlhttprequest',
  ping: 'ping',
  cspReport: 'csp_report',
  media: 'media',
  webSocket: 'websocket',
  other: 'other',
}

function frameUrl(details: OnBeforeRequestListenerDetails): string {
  try {
    return details.frame?.url || details.referrer
  } catch {
    // The frame was already disposed.
    return details.referrer
  }
}

/**
 * Global ad and tracker blocking (one switch for all accounts and websites) using Ghostery's
 * filter engine with EasyList/EasyPrivacy-based lists. Network requests only; the page itself
 * is never blocked. Filter lists are cached in data/adblock and refreshed weekly; if an update
 * fails, browsing continues with the cached lists (or without blocking if none exist yet).
 */
export class AdblockService {
  private engine: FiltersEngine | null = null
  private enabled = false
  private listsUpdatedAt: string | null = null
  private loading: Promise<void> | null = null
  private error: string | undefined
  private readonly sessions = new Set<Session>()
  private readonly cacheFile: string

  constructor(
    private readonly deps: {
      cacheDir: string
      log: Logger
      onChange: () => void
      onBlocked: () => void
      /** Filter lists to use; defaults to Ghostery's ads-and-tracking selection (EasyList, EasyPrivacy, uBlock filters). */
      listUrls?: readonly string[]
      /**
       * Download the stand-in scripts and images used by redirect rules (keeps pages working when
       * a script they expect is blocked). Off for tests, which use local lists only.
       */
      redirectResources?: boolean
    },
  ) {
    this.cacheFile = join(deps.cacheDir, `engine-v${ENGINE_VERSION}.bin`)
  }

  configure(ses: Session): void {
    this.sessions.add(ses)
    this.apply(ses)
  }

  state(): AdblockState {
    if (!this.enabled) return { status: 'off', listsUpdatedAt: this.listsUpdatedAt }
    if (this.engine) return { status: 'active', listsUpdatedAt: this.listsUpdatedAt }
    if (this.loading) return { status: 'loading', listsUpdatedAt: null }
    return { status: 'unavailable', listsUpdatedAt: null, error: this.error }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    for (const ses of this.sessions) this.apply(ses)
    if (enabled && !this.engine) void this.load()
    this.deps.onChange()
  }

  /** Downloads current filter lists now (Settings › Privacy › Update). */
  update(): Promise<void> {
    return this.refresh()
  }

  private apply(ses: Session): void {
    if (!this.enabled) {
      ses.webRequest.onBeforeRequest(null)
      return
    }
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, callback) => {
      const engine = this.enabled ? this.engine : null
      if (!engine || details.resourceType === 'mainFrame') return callback({})
      const request = Request.fromRawDetails({
        requestId: String(details.id),
        tabId: details.webContentsId ?? 0,
        url: details.url,
        type: REQUEST_TYPES[details.resourceType] ?? 'other',
        sourceUrl: frameUrl(details),
      })
      const { match, redirect } = engine.match(request)
      if (redirect) {
        this.deps.onBlocked()
        return callback({ redirectURL: redirect.dataUrl })
      }
      if (match) {
        this.deps.onBlocked()
        return callback({ cancel: true })
      }
      callback({})
    })
  }

  private load(): Promise<void> {
    this.loading ??= (async () => {
      try {
        if (existsSync(this.cacheFile)) {
          this.engine = FiltersEngine.deserialize(new Uint8Array(readFileSync(this.cacheFile)))
          const modified = statSync(this.cacheFile).mtime
          this.listsUpdatedAt = modified.toISOString()
          this.deps.log.info('adblock filter lists loaded from cache')
          if (Date.now() - modified.getTime() > MAX_AGE_MS) void this.refresh()
        } else {
          await this.refresh()
        }
      } catch (error) {
        this.deps.log.warn('adblock cache unreadable; downloading filter lists', error)
        await this.refresh()
      } finally {
        this.loading = null
        this.deps.onChange()
      }
    })()
    this.deps.onChange()
    return this.loading
  }

  private async refresh(): Promise<void> {
    try {
      // An error page must never replace good cached lists.
      const fetchOk = async (url: string) => {
        const response = await net.fetch(url)
        if (!response.ok) throw new Error(`filter download failed (HTTP ${response.status})`)
        return response
      }
      const [lists, resources] = await Promise.all([
        fetchLists(fetchOk, [...(this.deps.listUrls ?? adsAndTrackingLists)]),
        this.deps.redirectResources === false ? Promise.resolve(null) : fetchResources(fetchOk),
      ])
      const engine = FiltersEngine.parse(lists.join('\n'), {
        loadCosmeticFilters: false,
        loadNetworkFilters: true,
        enableHtmlFiltering: false,
      })
      if (resources) engine.updateResources(resources, String(resources.length))
      mkdirSync(this.deps.cacheDir, { recursive: true })
      const temporary = `${this.cacheFile}.tmp`
      writeFileSync(temporary, engine.serialize())
      renameSync(temporary, this.cacheFile)
      this.engine = engine
      this.listsUpdatedAt = new Date().toISOString()
      this.error = undefined
      this.deps.log.info('adblock filter lists updated')
    } catch (error) {
      this.error = 'The filter lists could not be downloaded. Websites load normally; blocking resumes after a successful update.'
      this.deps.log.warn('adblock filter list update failed', error)
    } finally {
      this.deps.onChange()
    }
  }
}
