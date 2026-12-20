/** Rectangle in screen coordinates (device-independent pixels). */
export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

const POPUP_DEFAULT = { width: 560, height: 680 }
const POPUP_MIN = { width: 240, height: 180 }

/** Size and position requested in window.open() features, e.g. "width=500,height=600,left=10,top=20". */
export function popupFeatureBounds(features: string): Partial<Record<'width' | 'height' | 'left' | 'top', number>> {
  const result: Partial<Record<'width' | 'height' | 'left' | 'top', number>> = {}
  const aliases: Record<string, 'width' | 'height' | 'left' | 'top'> = {
    width: 'width',
    innerwidth: 'width',
    height: 'height',
    innerheight: 'height',
    left: 'left',
    screenx: 'left',
    top: 'top',
    screeny: 'top',
  }
  for (const part of features.split(/[,;]/u)) {
    const [rawKey, rawValue] = part.split('=')
    const key = aliases[rawKey?.trim().toLowerCase() ?? '']
    const value = Number.parseInt(rawValue?.trim() ?? '', 10)
    if (key && Number.isFinite(value)) result[key] = value
  }
  return result
}

/** Keeps a popup on the visible work area, with a sensible size, whatever the page asked for. */
export function clampPopupBounds(requested: ReturnType<typeof popupFeatureBounds>, workArea: Bounds, parent: Bounds): Bounds {
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))
  const width = clamp(requested.width ?? POPUP_DEFAULT.width, POPUP_MIN.width, workArea.width)
  const height = clamp(requested.height ?? POPUP_DEFAULT.height, POPUP_MIN.height, workArea.height)
  const x = requested.left ?? parent.x + Math.round((parent.width - width) / 2)
  const y = requested.top ?? parent.y + Math.round((parent.height - height) / 2)
  return {
    x: clamp(x, workArea.x, workArea.x + workArea.width - width),
    y: clamp(y, workArea.y, workArea.y + workArea.height - height),
    width,
    height,
  }
}
