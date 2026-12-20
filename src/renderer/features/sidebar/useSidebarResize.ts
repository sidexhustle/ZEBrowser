import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { setSidebarWidth as saveSidebarWidth, useSidebarWidth } from '@/state/preferences-store'

export interface SidebarSizing {
  width: number
  min: number
  max: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

interface Drag {
  pointerId: number
  startX: number
  startWidth: number
  latest: number
}

/**
 * Drag-to-resize for the sidebar. The width is remembered in the saved settings;
 * during a drag only local state changes and the preference is written on release.
 * Uses pointer capture, so a cancelled drag (e.g. a touch pan) reverts cleanly.
 * Keyboard: ←/→ resize (Shift = larger steps), Home resets; double-click resets.
 */
export function useSidebarResize(sizing: SidebarSizing) {
  const stored = useSidebarWidth()
  const setSidebarWidth = useCallback((width: number) => saveSidebarWidth(width), [])
  const [dragWidth, setDragWidth] = useState<number | null>(null)
  const drag = useRef<Drag | null>(null)
  const width = clamp(dragWidth ?? stored ?? sizing.width, sizing.min, sizing.max)

  useEffect(
    () => () => {
      document.body.style.cursor = ''
    },
    [],
  )

  const finish = useCallback(
    (commit: boolean) => {
      const current = drag.current
      if (!current) return
      drag.current = null
      document.body.style.cursor = ''
      if (commit) setSidebarWidth(current.latest)
      setDragWidth(null)
    },
    [setSidebarWidth],
  )

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: width, latest: width }
      document.body.style.cursor = 'col-resize'
    },
    [width],
  )

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const current = drag.current
      if (!current || current.pointerId !== event.pointerId) return
      current.latest = clamp(current.startWidth + event.clientX - current.startX, sizing.min, sizing.max)
      setDragWidth(current.latest)
    },
    [sizing.max, sizing.min],
  )

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const step = event.shiftKey ? 48 : 16
      if (event.key === 'ArrowLeft') setSidebarWidth(clamp(width - step, sizing.min, sizing.max))
      else if (event.key === 'ArrowRight') setSidebarWidth(clamp(width + step, sizing.min, sizing.max))
      else if (event.key === 'Home') setSidebarWidth(sizing.width)
      else return
      event.preventDefault()
    },
    [setSidebarWidth, sizing.max, sizing.min, sizing.width, width],
  )

  const handleProps = {
    role: 'separator',
    'aria-orientation': 'vertical' as const,
    'aria-label': 'Resize sidebar',
    'aria-valuenow': width,
    'aria-valuemin': sizing.min,
    'aria-valuemax': sizing.max,
    tabIndex: 0,
    onPointerDown,
    onPointerMove,
    onPointerUp: () => finish(true),
    onPointerCancel: () => finish(false),
    onLostPointerCapture: () => finish(true),
    onKeyDown,
    onDoubleClick: () => setSidebarWidth(sizing.width),
  }

  return { width, handleProps, dragging: dragWidth !== null }
}
