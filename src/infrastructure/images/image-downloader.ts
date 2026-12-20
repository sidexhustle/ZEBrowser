import { lookup } from 'node:dns/promises'
import { session, type Session } from 'electron'
import { IMAGE_LIMITS, IMAGE_MESSAGES, ImageError, imageInfo, imageLinkUrl, isPrivateAddress, isLoopback } from '@core/domain/images'
import type { Logger } from '../platform/logger'

/**
 * Downloads an image the user pasted the link of (account pictures, bookmark icons). It uses its
 * own session without cookies or website data, so no account's login is sent; every request —
 * also each redirect — is checked before it leaves: web addresses on the internet only, also
 * after resolving the host name. The image is accepted by its content (type and pixel size from
 * the header), at most 5 MB, within 15 seconds. Nothing is stored: the UI keeps the image only
 * when the user saves.
 */
export class ImageDownloader {
  private images: Session | null = null
  private busy = false
  /** Why the last request was refused by the address check. */
  private refused: string | null = null
  /** Requests of the current download: the first one and its redirects. */
  private requests = 0

  constructor(private readonly deps: { log: Logger; allowLoopback: boolean }) {}

  async download(link: string): Promise<{ dataUrl: string }> {
    const url = imageLinkUrl(link, { allowLoopback: this.deps.allowLoopback })
    if (this.busy) throw new ImageError(IMAGE_MESSAGES.busy)
    this.busy = true
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), IMAGE_LIMITS.timeoutMs)
    try {
      this.refused = null
      this.requests = 0
      let response: Response
      try {
        response = await this.session().fetch(url, {
          signal: controller.signal,
          redirect: 'follow',
          credentials: 'omit',
          headers: { Accept: 'image/png,image/jpeg,image/gif,image/webp,image/x-icon;q=0.9,*/*;q=0.5' },
        })
      } catch {
        throw new ImageError(this.refused ?? (controller.signal.aborted ? IMAGE_MESSAGES.timeout : IMAGE_MESSAGES.failed))
      }
      if (!response.ok) throw new ImageError(`The website answered with an error (${response.status}).`)
      if (Number(response.headers.get('content-length') ?? 0) > IMAGE_LIMITS.bytes) throw new ImageError(IMAGE_MESSAGES.tooLarge)
      const bytes = await this.read(response, controller)
      const info = imageInfo(bytes)
      this.deps.log.info(`image downloaded: ${info.type} ${info.width}×${info.height}, ${bytes.length} bytes`)
      return { dataUrl: `data:${info.mime};base64,${Buffer.from(bytes).toString('base64')}` }
    } finally {
      clearTimeout(timer)
      this.busy = false
    }
  }

  /** The body, stopped as soon as it is larger than allowed. */
  private async read(response: Response, controller: AbortController): Promise<Uint8Array> {
    const reader = response.body?.getReader()
    if (!reader) throw new ImageError(IMAGE_MESSAGES.notImage)
    const chunks: Uint8Array[] = []
    let size = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.length
        if (size > IMAGE_LIMITS.bytes) {
          controller.abort()
          throw new ImageError(IMAGE_MESSAGES.tooLarge)
        }
        chunks.push(value)
      }
    } catch (error) {
      if (error instanceof ImageError) throw error
      throw new ImageError(controller.signal.aborted ? IMAGE_MESSAGES.timeout : IMAGE_MESSAGES.failed)
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.length
    }
    return bytes
  }

  /** Why a request address may not be contacted, or null. */
  private async refusal(address: string): Promise<string | null> {
    let url: string
    try {
      url = imageLinkUrl(address, { allowLoopback: this.deps.allowLoopback })
    } catch (error) {
      return error instanceof ImageError ? error.message : IMAGE_MESSAGES.notLink
    }
    const host = new URL(url).hostname.replace(/^\[|\]$/gu, '')
    if (this.deps.allowLoopback && isLoopback(host)) return null
    try {
      const addresses = await lookup(host, { all: true, verbatim: true })
      if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) return IMAGE_MESSAGES.local
    } catch {
      return IMAGE_MESSAGES.failed
    }
    return null
  }

  private session(): Session {
    if (!this.images) {
      const images = session.fromPartition('ze-image-download', { cache: false })
      // Every request, including each redirect, is checked before it is sent.
      images.webRequest.onBeforeRequest((details, callback) => {
        this.requests += 1
        const tooMany = this.requests > IMAGE_LIMITS.redirects + 1 ? IMAGE_MESSAGES.failed : null
        void (tooMany ? Promise.resolve(tooMany) : this.refusal(details.url)).then((reason) => {
          if (reason) this.refused = reason
          callback({ cancel: reason !== null })
        })
      })
      images.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
      this.images = images
    }
    return this.images
  }
}
