/**
 * Windows screen sizes expressed as the CSS viewport of a maximised frameless window:
 * width / scale × (height / scale − 48px taskbar), rendered at the matching pixel ratio.
 */
export interface ReviewViewport {
  id: string
  label: string
  width: number
  height: number
  scale: number
}

export const VIEWPORTS: ReviewViewport[] = [
  { id: '1366x768', label: '1366×768 @100%', width: 1366, height: 720, scale: 1 },
  { id: '1366x768-125pct', label: '1366×768 @125% (worst case)', width: 1093, height: 566, scale: 1.25 },
  { id: '1920x1080', label: '1920×1080 @100%', width: 1920, height: 1032, scale: 1 },
  { id: '1920x1080-125pct', label: '1920×1080 @125%', width: 1536, height: 816, scale: 1.25 },
  { id: '1920x1080-150pct', label: '1920×1080 @150%', width: 1280, height: 672, scale: 1.5 },
  { id: '2560x1440', label: '2560×1440 @100%', width: 2560, height: 1392, scale: 1 },
  { id: '2560x1440-150pct', label: '2560×1440 @150%', width: 1707, height: 912, scale: 1.5 },
]
