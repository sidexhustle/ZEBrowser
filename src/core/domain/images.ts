import { normalizeUrl } from './navigation'

/**
 * Images the user asks to download from a link (account pictures, bookmark icons). Only images on
 * the internet are downloaded; their size is read from the file header before anything decodes them.
 */
export const IMAGE_LIMITS = {
  bytes: 5 * 1024 * 1024,
  /** Width and height. */
  pixels: 4096,
  timeoutMs: 15_000,
  redirects: 5,
  urlLength: 2048,
} as const

export type ImageType = 'png' | 'jpeg' | 'gif' | 'webp' | 'ico'

export const IMAGE_MIME: Record<ImageType, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
}

/** A problem with an image link or download; the message is shown to the user. */
export class ImageError extends Error {
  override readonly name = 'ImageError'
}

export const IMAGE_MESSAGES = {
  notLink: 'Paste the link of an image on the internet (it starts with https://).',
  local: 'Links to this computer or the local network cannot be used.',
  tooLarge: 'The image is larger than 5 MB.',
  tooManyPixels: `The image is larger than ${IMAGE_LIMITS.pixels} × ${IMAGE_LIMITS.pixels} pixels.`,
  notImage: 'The link does not lead to a PNG, JPEG, GIF, WebP or ICO image.',
  timeout: 'The image took too long to download.',
  failed: 'The image could not be downloaded. Check the link and the internet connection.',
  busy: 'Another image is being downloaded.',
} as const

function ipv4(host: string): number[] | null {
  const parts = host.split('.')
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/u.test(part))) return null
  const bytes = parts.map(Number)
  return bytes.every((byte) => byte <= 255) ? bytes : null
}

function privateIpv4([a, b]: number[]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  )
}

/** Whether an IP address (v4 or v6) belongs to this computer, a local network or is not a normal address. */
export function isPrivateAddress(address: string): boolean {
  const host = address.replace(/^\[|\]$/gu, '').toLowerCase()
  const v4 = ipv4(host)
  if (v4) return privateIpv4(v4)
  if (!host.includes(':')) return false
  // IPv4 written inside IPv6 (::ffff:10.0.0.1).
  const mapped = /^(?:0{0,4}:){0,5}(?:0{0,4}:)?ffff:(\d+\.\d+\.\d+\.\d+)$/u.exec(host) ?? /^::(\d+\.\d+\.\d+\.\d+)$/u.exec(host)
  if (mapped) {
    const inner = ipv4(mapped[1])
    return inner ? privateIpv4(inner) : true
  }
  const hextets = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/u.exec(host)
  if (hextets) {
    const high = Number.parseInt(hextets[1], 16)
    return privateIpv4([high >> 8, high & 0xff])
  }
  if (host === '::' || host === '::1') return true
  const first = Number.parseInt(host.split(':')[0] || '0', 16)
  // fc00::/7 unique local, fe80::/10 link-local, ff00::/8 multicast.
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00
}

/** Whether a host name or address is this computer or the local network by its name alone. */
export function isLocalHost(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/u, '')
  return (
    name === 'localhost' || name.endsWith('.localhost') || name.endsWith('.local') || name.endsWith('.internal') || isPrivateAddress(name)
  )
}

/** Whether a loopback address of the automated tests' local site (test mode only). */
export function isLoopback(host: string): boolean {
  const name = host.replace(/^\[|\]$/gu, '')
  return name === '::1' || ipv4(name)?.[0] === 127
}

/**
 * The address of an image link, or an ImageError: an http(s) web address without user name or
 * password, not on this computer or the local network (by its name or IP address).
 */
export function imageLinkUrl(raw: string, options: { allowLoopback?: boolean } = {}): string {
  const text = raw.trim()
  if (!text || text.length > IMAGE_LIMITS.urlLength) throw new ImageError(IMAGE_MESSAGES.notLink)
  const url = normalizeUrl(text)
  if (!url) throw new ImageError(IMAGE_MESSAGES.notLink)
  const parsed = new URL(url)
  if (parsed.username || parsed.password) throw new ImageError(IMAGE_MESSAGES.notLink)
  if (isLocalHost(parsed.hostname) && !(options.allowLoopback && isLoopback(parsed.hostname))) throw new ImageError(IMAGE_MESSAGES.local)
  return url
}

const be16 = (bytes: Uint8Array, at: number) => (bytes[at] << 8) | bytes[at + 1]
const be32 = (bytes: Uint8Array, at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0
const le16 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8)
const le32 = (bytes: Uint8Array, at: number) => (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0
const le24 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)
const ascii = (bytes: Uint8Array, at: number, text: string) => [...text].every((char, index) => bytes[at + index] === char.charCodeAt(0))

function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  let at = 2
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]
    if (marker === 0xff) {
      at += 1
      continue
    }
    // Markers without a length.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      at += 2
      continue
    }
    // Start of frame (not DHT, JPG, DAC): height and width.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: be16(bytes, at + 5), width: be16(bytes, at + 7) }
    }
    const length = be16(bytes, at + 2)
    if (length < 2) return null
    at += 2 + length
  }
  return null
}

/**
 * Size of a GIF: its screen and its first frame — browsers enlarge the image to a first frame that
 * is larger than the screen, so both count. Null when no frame follows.
 */
function gifSize(bytes: Uint8Array): { width: number; height: number } | null {
  let width = le16(bytes, 6)
  let height = le16(bytes, 8)
  const flags = bytes[10]
  let at = 13 + (flags & 0x80 ? 3 * (1 << ((flags & 7) + 1)) : 0)
  while (at < bytes.length) {
    const block = bytes[at]
    if (block === 0x2c) {
      if (at + 9 >= bytes.length) return null
      width = Math.max(width, le16(bytes, at + 1) + le16(bytes, at + 5))
      height = Math.max(height, le16(bytes, at + 3) + le16(bytes, at + 7))
      return { width, height }
    }
    // Extensions (comments, animation control …): sub-blocks until an empty one.
    if (block !== 0x21) return null
    at += 2
    while (at < bytes.length && bytes[at] !== 0) at += bytes[at] + 1
    at += 1
  }
  return null
}

/** Size of an ICO: the largest of its directory entries and of the images inside them. */
function icoSize(bytes: Uint8Array): { width: number; height: number } | null {
  const count = le16(bytes, 4)
  if (count === 0 || bytes.length < 6 + count * 16) return null
  let width = 0
  let height = 0
  for (let index = 0; index < count; index += 1) {
    const entry = 6 + index * 16
    const offset = le32(bytes, entry + 12)
    if (offset + 24 > bytes.length) return null
    width = Math.max(width, bytes[entry] || 256)
    height = Math.max(height, bytes[entry + 1] || 256)
    if (ascii(bytes, offset, '\u0089PNG')) {
      // An embedded PNG is decoded at its own size.
      width = Math.max(width, be32(bytes, offset + 16))
      height = Math.max(height, be32(bytes, offset + 20))
    } else {
      // An embedded bitmap: its header's width and (doubled, for the mask) height.
      width = Math.max(width, Math.abs(le32(bytes, offset + 4) | 0))
      height = Math.max(height, Math.ceil(Math.abs(le32(bytes, offset + 8) | 0) / 2))
    }
  }
  return { width, height }
}

function rawInfo(bytes: Uint8Array): { type: ImageType; width: number; height: number } | null {
  if (bytes.length >= 24 && ascii(bytes, 0, '\u0089PNG\r\n\u001a\n') && ascii(bytes, 12, 'IHDR')) {
    return { type: 'png', width: be32(bytes, 16), height: be32(bytes, 20) }
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const size = jpegSize(bytes)
    return size ? { type: 'jpeg', ...size } : null
  }
  if (bytes.length >= 13 && (ascii(bytes, 0, 'GIF87a') || ascii(bytes, 0, 'GIF89a'))) {
    const size = gifSize(bytes)
    return size ? { type: 'gif', ...size } : null
  }
  if (bytes.length >= 30 && ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) {
    if (ascii(bytes, 12, 'VP8 ')) return { type: 'webp', width: le16(bytes, 26) & 0x3fff, height: le16(bytes, 28) & 0x3fff }
    if (ascii(bytes, 12, 'VP8L') && bytes[20] === 0x2f) {
      const [b0, b1, b2, b3] = [bytes[21], bytes[22], bytes[23], bytes[24]]
      return { type: 'webp', width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) }
    }
    if (ascii(bytes, 12, 'VP8X')) return { type: 'webp', width: 1 + le24(bytes, 24), height: 1 + le24(bytes, 27) }
    return null
  }
  if (bytes.length >= 22 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) {
    const size = icoSize(bytes)
    return size ? { type: 'ico', ...size } : null
  }
  return null
}

/**
 * Type and size of an image from its first bytes (never from the name or the server's word), or
 * an ImageError when it is not a supported image or has too many pixels.
 */
export function imageInfo(bytes: Uint8Array): { type: ImageType; mime: string; width: number; height: number } {
  const info = rawInfo(bytes)
  if (!info || info.width < 1 || info.height < 1) throw new ImageError(IMAGE_MESSAGES.notImage)
  if (info.width > IMAGE_LIMITS.pixels || info.height > IMAGE_LIMITS.pixels) throw new ImageError(IMAGE_MESSAGES.tooManyPixels)
  return { ...info, mime: IMAGE_MIME[info.type] }
}
