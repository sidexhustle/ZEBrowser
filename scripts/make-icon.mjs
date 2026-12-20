// Regenerates resources/icon.ico and resources/icon.png from src/renderer/public/favicon.svg
// (`node scripts/make-icon.mjs`). Renders with the installed Microsoft Edge; no downloads.
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const svg = readFileSync('src/renderer/public/favicon.svg', 'utf8')
const sizes = [16, 24, 32, 48, 64, 128, 256]
const browser = await chromium.launch({ channel: 'msedge' })
const page = await browser.newPage()
const images = []
for (const size of sizes) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  )
  images.push({ size, png: await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }) })
}
await browser.close()

// ICO container with PNG-compressed images (supported since Windows Vista).
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
let offset = 6 + 16 * images.length
const entries = images.map(({ size, png }) => {
  const entry = Buffer.alloc(16)
  entry.writeUInt8(size >= 256 ? 0 : size, 0)
  entry.writeUInt8(size >= 256 ? 0 : size, 1)
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(png.length, 8)
  entry.writeUInt32LE(offset, 12)
  offset += png.length
  return entry
})
writeFileSync('resources/icon.ico', Buffer.concat([header, ...entries, ...images.map((image) => image.png)]))
writeFileSync('resources/icon.png', images[images.length - 1].png)
console.log(`resources/icon.ico (${sizes.join(', ')} px) and resources/icon.png written`)
