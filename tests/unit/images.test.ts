import { describe, expect, it } from 'vitest'
import { IMAGE_MESSAGES, imageInfo, imageLinkUrl, isPrivateAddress } from '@core/domain/images'

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(values.flatMap((value) => (typeof value === 'string' ? [...value].map((char) => char.charCodeAt(0)) : [value])))
const be32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]
const le16 = (value: number) => [value & 255, (value >> 8) & 255]
const le32 = (value: number) => [...le16(value & 0xffff), ...le16(value >>> 16)]
const png = (width: number, height: number) =>
  bytes(0x89, 'PNG\r\n', 0x1a, '\n', 0, 0, 0, 13, 'IHDR', ...be32(width), ...be32(height), 8, 6, 0, 0, 0)

/** An ICO with one directory entry (size `size`) pointing to `image`. */
const ico = (image: Uint8Array, size: number) =>
  bytes(0, 0, 1, 0, 1, 0, size, size, 0, 0, 1, 0, 32, 0, ...le32(image.length), ...le32(22), ...image)

describe('image links', () => {
  it('accepts web addresses on the internet only', () => {
    expect(imageLinkUrl(' https://images.example/cat.png ')).toBe('https://images.example/cat.png')
    expect(imageLinkUrl('images.example/cat.png')).toBe('https://images.example/cat.png')
    for (const link of [
      '',
      'javascript:alert(1)',
      'file:///C:/picture.png',
      'data:image/png;base64,AAAA',
      'https://user:secret@images.example/a.png',
      `https://images.example/${'a'.repeat(3000)}`,
    ]) {
      expect(() => imageLinkUrl(link)).toThrow(IMAGE_MESSAGES.notLink)
    }
    for (const link of [
      'http://localhost/a.png',
      'http://127.0.0.1/a.png',
      'http://192.168.1.1/a.png',
      'http://10.0.0.8/a.png',
      'http://172.20.0.1/a.png',
      'http://169.254.169.254/latest',
      'http://printer.local/a.png',
      'http://router.internal/a.png',
    ]) {
      expect(() => imageLinkUrl(link)).toThrow(IMAGE_MESSAGES.local)
    }
    // The local test site in automated tests only.
    expect(imageLinkUrl('http://127.0.0.1:4000/picture.png', { allowLoopback: true })).toBe('http://127.0.0.1:4000/picture.png')
    expect(() => imageLinkUrl('http://192.168.1.1/a.png', { allowLoopback: true })).toThrow(IMAGE_MESSAGES.local)
  })

  it('recognises addresses of this computer and local networks', () => {
    for (const address of [
      '127.0.0.1',
      '0.0.0.0',
      '10.1.2.3',
      '100.64.0.1',
      '172.31.255.255',
      '192.168.0.1',
      '169.254.1.1',
      '224.0.0.1',
      '::1',
      '::',
      'fe80::1',
      'fd12:3456::1',
      '::ffff:10.0.0.1',
      '::ffff:7f00:1',
      '[::1]',
    ]) {
      expect(isPrivateAddress(address)).toBe(true)
    }
    for (const address of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700::1111', 'images.example']) {
      expect(isPrivateAddress(address)).toBe(false)
    }
  })
})

describe('image content', () => {
  it('reads the type and size from the header of PNG, JPEG, GIF, WebP and ICO images', () => {
    expect(imageInfo(png(64, 32))).toEqual({ type: 'png', mime: 'image/png', width: 64, height: 32 })
    const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16, ...new Array<number>(14).fill(0), 0xff, 0xc0, 0, 17, 8, 0, 48, 0, 96, 3, 0, 0, 0, 0)
    expect(imageInfo(jpeg)).toMatchObject({ type: 'jpeg', width: 96, height: 48 })
    // Screen 20×10, a comment extension, then the first frame (2×2 at 0,0).
    const gif = bytes('GIF89a', ...le16(20), ...le16(10), 0, 0, 0, 0x21, 0xfe, 3, 'abc', 0, 0x2c, 0, 0, 0, 0, ...le16(2), ...le16(2), 0)
    expect(imageInfo(gif)).toMatchObject({ type: 'gif', width: 20, height: 10 })
    const vp8x = bytes('RIFF', 0, 0, 0, 0, 'WEBP', 'VP8X', 10, 0, 0, 0, 0, 0, 0, 0, 99, 0, 0, 49, 0, 0)
    expect(imageInfo(vp8x)).toMatchObject({ type: 'webp', width: 100, height: 50 })
    const vp8 = bytes('RIFF', 0, 0, 0, 0, 'WEBP', 'VP8 ', 0, 0, 0, 0, 0, 0, 0, 0x9d, 0x01, 0x2a, 32, 0, 16, 0)
    expect(imageInfo(vp8)).toMatchObject({ type: 'webp', width: 32, height: 16 })
    expect(imageInfo(ico(png(16, 16), 16))).toMatchObject({ type: 'ico', width: 16, height: 16 })
    // Directory size 0 means 256; an embedded bitmap counts its header (height doubled for the mask).
    const bitmap = bytes(40, 0, 0, 0, ...le32(48), ...le32(96), 1, 0, 32, 0, ...new Array<number>(12).fill(0))
    expect(imageInfo(ico(bitmap, 0))).toMatchObject({ type: 'ico', width: 256, height: 256 })
  })

  it('refuses web pages, SVG, unknown files and images with too many pixels', () => {
    expect(() => imageInfo(bytes('<!DOCTYPE html><html><body>Not an image</body></html>'))).toThrow(IMAGE_MESSAGES.notImage)
    expect(() => imageInfo(bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toThrow(IMAGE_MESSAGES.notImage)
    expect(() => imageInfo(new Uint8Array(0))).toThrow(IMAGE_MESSAGES.notImage)
    expect(() => imageInfo(png(0, 10))).toThrow(IMAGE_MESSAGES.notImage)
    expect(() => imageInfo(png(5000, 5000))).toThrow(IMAGE_MESSAGES.tooManyPixels)
    expect(() => imageInfo(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 1, 0, 0, 0, 0, 0, 0))).toThrow(IMAGE_MESSAGES.notImage)
    // A tiny GIF screen with a huge first frame (browsers would enlarge the image to the frame).
    const gifBomb = bytes('GIF89a', ...le16(1), ...le16(1), 0, 0, 0, 0x2c, 0, 0, 0, 0, ...le16(20000), ...le16(20000), 0)
    expect(() => imageInfo(gifBomb)).toThrow(IMAGE_MESSAGES.tooManyPixels)
    expect(() => imageInfo(bytes('GIF89a', ...le16(1), ...le16(1), 0, 0, 0, 0x3b))).toThrow(IMAGE_MESSAGES.notImage)
    // An icon whose directory says 16×16 but whose embedded PNG is huge, or that points outside the file.
    expect(() => imageInfo(ico(png(5000, 5000), 16))).toThrow(IMAGE_MESSAGES.tooManyPixels)
    const outside = ico(png(16, 16), 16)
    outside.set(le32(9999), 18)
    expect(() => imageInfo(outside)).toThrow(IMAGE_MESSAGES.notImage)
  })
})
