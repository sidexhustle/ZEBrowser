import { useEffect, useRef, useState, type CSSProperties } from 'react'

const FADE = 28

/**
 * Fades the edge(s) of a scroll container where content is hidden, as a visual cue that
 * more items exist. Horizontal containers also scroll with the vertical mouse wheel.
 * Vertical containers only fade the bottom edge (sticky headers stay crisp at the top).
 */
export function useScrollFade<T extends HTMLElement>(axis: 'x' | 'y') {
  const ref = useRef<T>(null)
  const [overflow, setOverflow] = useState({ start: false, end: false })

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => {
      const position = axis === 'x' ? element.scrollLeft : element.scrollTop
      const visible = axis === 'x' ? element.clientWidth : element.clientHeight
      const total = axis === 'x' ? element.scrollWidth : element.scrollHeight
      setOverflow((previous) => {
        const next = { start: position > 1, end: position + visible < total - 1 }
        return previous.start === next.start && previous.end === next.end ? previous : next
      })
    }
    update()
    const resizeObserver = new ResizeObserver(update)
    resizeObserver.observe(element)
    const mutationObserver = new MutationObserver(update)
    mutationObserver.observe(element, { childList: true, subtree: true })
    element.addEventListener('scroll', update, { passive: true })
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      element.scrollLeft += event.deltaY
      event.preventDefault()
    }
    if (axis === 'x') element.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      resizeObserver.disconnect()
      mutationObserver.disconnect()
      element.removeEventListener('scroll', update)
      element.removeEventListener('wheel', onWheel)
    }
  }, [axis])

  const direction = axis === 'x' ? 'to right' : 'to bottom'
  const fadeStart = axis === 'x' && overflow.start
  const style: CSSProperties | undefined =
    fadeStart || overflow.end
      ? {
          maskImage: `linear-gradient(${direction}, ${fadeStart ? `transparent, black ${FADE}px` : 'black'}, ${
            overflow.end ? `black calc(100% - ${FADE}px), transparent` : 'black'
          })`,
        }
      : undefined

  return { ref, style, overflowing: overflow.start || overflow.end }
}
