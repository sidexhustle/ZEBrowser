/** Reads an uploaded image and scales it to a small square avatar (kept locally as a data URL). */
export async function readAvatarImage(file: File, size = 96): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file (PNG, JPG, WebP, GIF or SVG).')
  if (file.size > 5 * 1024 * 1024) throw new Error('The image is larger than 5 MB.')
  return avatarFromImage(await readAsDataUrl(file), size)
}

/** A file as a data: URL (the desktop app's content security policy allows only data: images, not blob: URLs). */
export function readAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The image could not be read.')))
    reader.onerror = () => reject(new Error('The image could not be read.'))
    reader.readAsDataURL(file)
  })
}

/** An image (data: URL) cut to a centred square and scaled to a small avatar. */
export async function avatarFromImage(url: string, size = 96): Promise<string> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image()
    element.onload = () => resolve(element)
    element.onerror = () => reject(new Error('The image could not be read.'))
    element.src = url
  })
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The image could not be processed.')
  const side = Math.min(image.naturalWidth, image.naturalHeight)
  context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size)
  return canvas.toDataURL('image/webp', 0.9)
}
