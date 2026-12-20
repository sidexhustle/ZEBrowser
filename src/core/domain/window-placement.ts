import { z } from 'zod'
import type { Bounds } from './popup-bounds'
import type { AccountId, TabId } from './types'

/** Position, size and state of a window on the screen (device-independent pixels). */
export interface WindowPlacement extends Bounds {
  maximized: boolean
}

/** A tab shown in its own window, remembered so the window reopens after a restart. */
export interface SavedTabWindow {
  tabId: TabId
  accountId: AccountId
  placement: WindowPlacement
}

/** Height of a tab window's title row (its toolbar, where the window is grabbed and moved). */
export const TAB_WINDOW_TITLE_HEIGHT = 40
/** The title row must lie this far inside a screen's work area to be reachable with the mouse. */
const MIN_GRAB_WIDTH = 120
const TAB_WINDOW_MIN = { width: 480, height: 360 }
const TAB_WINDOW_OFFSET = 40
/** At most this many tab windows are open (and remembered) at once. */
export const MAX_TAB_WINDOWS = 50

/**
 * True when the window's title row lies inside one of the work areas over a width that can be
 * grabbed — a window whose corner is visible but whose title row is off-screen cannot be moved back.
 */
export function isTitleRowReachable(bounds: Bounds, workAreas: readonly Bounds[]): boolean {
  return workAreas.some((area) => {
    const overlapX = Math.min(area.x + area.width, bounds.x + bounds.width) - Math.max(area.x, bounds.x)
    return overlapX >= MIN_GRAB_WIDTH && bounds.y >= area.y && bounds.y + TAB_WINDOW_TITLE_HEIGHT <= area.y + area.height
  })
}

/**
 * Where a new tab window opens: a little smaller than the main window and offset from it (more for
 * every tab window already open), always inside the work area of the main window's screen.
 */
export function defaultTabWindowBounds(main: Bounds, workArea: Bounds, openWindows: number): Bounds {
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))
  const width = clamp(Math.round(main.width * 0.7), Math.min(TAB_WINDOW_MIN.width, workArea.width), workArea.width)
  const height = clamp(Math.round(main.height * 0.8), Math.min(TAB_WINDOW_MIN.height, workArea.height), workArea.height)
  const offset = TAB_WINDOW_OFFSET * (openWindows + 1)
  return {
    x: clamp(main.x + offset, workArea.x, workArea.x + workArea.width - width),
    y: clamp(main.y + offset, workArea.y, workArea.y + workArea.height - height),
    width,
    height,
  }
}

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9~_-]{0,127}$/u)
const coordinate = z.number().int().min(-100_000).max(100_000)
const size = z.number().int().min(1).max(100_000)
const savedWindow = z.object({
  tabId: id,
  accountId: id,
  x: coordinate,
  y: coordinate,
  width: size,
  height: size,
  maximized: z.boolean(),
})

/** Reads remembered tab windows tolerantly: anything invalid is skipped, never an error. */
export function parseSavedTabWindows(value: unknown): SavedTabWindow[] {
  const windows = (value as { windows?: unknown } | null)?.windows
  if (!Array.isArray(windows)) return []
  const result: SavedTabWindow[] = []
  for (const item of windows.slice(0, MAX_TAB_WINDOWS)) {
    const parsed = savedWindow.safeParse(item)
    if (!parsed.success || result.some((saved) => saved.tabId === parsed.data.tabId)) continue
    const { tabId, accountId, x, y, width, height, maximized } = parsed.data
    result.push({ tabId, accountId, placement: { x, y, width, height, maximized } })
  }
  return result
}

/** The stored form of the open tab windows (see parseSavedTabWindows). */
export function serializeTabWindows(windows: readonly SavedTabWindow[]): { windows: Record<string, unknown>[] } {
  return {
    windows: windows.slice(0, MAX_TAB_WINDOWS).map(({ tabId, accountId, placement }) => ({
      tabId,
      accountId,
      x: Math.round(placement.x),
      y: Math.round(placement.y),
      width: Math.round(placement.width),
      height: Math.round(placement.height),
      maximized: placement.maximized,
    })),
  }
}
