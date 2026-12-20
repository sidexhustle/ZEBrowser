import { useCallback, useLayoutEffect, useRef } from 'react'
import { bridge } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { selectCovered, selectPartlyCovered, useOverlays } from '@/state/overlay'

/**
 * Placeholder for the real web page in the desktop app. The page itself is drawn by the main
 * process exactly over this element; while a menu or dialog is open the page is hidden so the
 * menu is not covered by it, and a still picture of the page is shown here instead.
 */
export function NativeViewHost({ tabId }: { tabId: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const covered = useOverlays(selectCovered)
  const partly = useOverlays(selectPartlyCovered)
  const snapshot = useBrowserState((state) => state.snapshot)
  const overlay = useRef({ covered, partly })

  const report = useCallback(() => {
    const element = ref.current
    if (!element || !bridge) return
    const rect = element.getBoundingClientRect()
    void bridge.invoke('view:layout', {
      bounds: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
      overlay: overlay.current.covered,
      snapshot: overlay.current.partly,
    })
  }, [])

  // Position and size; the page is hidden only when this placeholder goes away.
  useLayoutEffect(() => {
    const element = ref.current
    if (!element || !bridge) return
    let frame = 0
    const schedule = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          report()
        })
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(element)
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', schedule)
      void bridge?.invoke('view:layout', { bounds: null, overlay: overlay.current.covered })
    }
  }, [report])

  // Menus, dialogs and the settings page opening or closing.
  useLayoutEffect(() => {
    overlay.current = { covered, partly }
    report()
  }, [covered, partly, report])

  return (
    <div ref={ref} className="relative h-full w-full overflow-hidden" data-testid="web-view-host">
      {covered && snapshot?.tabId === tabId && (
        <img
          src={snapshot.dataUrl}
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 size-full select-none"
          data-testid="page-snapshot"
        />
      )}
    </div>
  )
}
