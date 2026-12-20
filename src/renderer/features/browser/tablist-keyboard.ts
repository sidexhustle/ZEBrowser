import type { KeyboardEvent } from 'react'

/** Arrow/Home/End keyboard navigation between the tabs of a tab list (focus only; Enter selects). */
export function onTabListKeyDown(event: KeyboardEvent<HTMLElement>, orientation: 'horizontal' | 'vertical') {
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'))
  const index = tabs.indexOf(document.activeElement as HTMLElement)
  if (index < 0 || tabs.length === 0) return
  const forward = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown'
  const backward = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp'
  let target: number
  if (event.key === forward) target = (index + 1) % tabs.length
  else if (event.key === backward) target = (index - 1 + tabs.length) % tabs.length
  else if (event.key === 'Home') target = 0
  else if (event.key === 'End') target = tabs.length - 1
  else return
  event.preventDefault()
  tabs[target].focus()
}
