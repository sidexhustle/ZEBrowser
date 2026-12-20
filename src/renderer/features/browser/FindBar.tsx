import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { bridge } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { usePageTarget } from '@/state/page-target'
import { IconButton } from './IconButton'

export const FOCUS_FIND_EVENT = 'ze:focus-find'

export function openFindBar(): void {
  useBrowserState.setState({ findOpen: true })
  window.dispatchEvent(new Event(FOCUS_FIND_EVENT))
}

export function closeFindBar(): void {
  if (!useBrowserState.getState().findOpen) return
  useBrowserState.setState({ findOpen: false })
  void bridge?.invoke('find:stop', {})
  void bridge?.invoke('view:focusPage', {})
}

/** Find in page (Ctrl+F): a slim bar above the page; Enter / Shift+Enter jump between matches. */
export function FindBar() {
  const open = useBrowserState((state) => state.findOpen)
  const find = useBrowserState((state) => state.find)
  const targetTabId = usePageTarget().tab?.id ?? null
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const focus = () => requestAnimationFrame(() => inputRef.current?.select())
    window.addEventListener(FOCUS_FIND_EVENT, focus)
    return () => window.removeEventListener(FOCUS_FIND_EVENT, focus)
  }, [])

  // Searching belongs to one page: switching tab or account closes the bar (a tab window's page never changes).
  useEffect(() => closeFindBar, [targetTabId])

  if (!open) return null
  const query = (value: string, forward: boolean, findNext: boolean) =>
    void bridge?.invoke('find:query', { text: value, forward, findNext })
  const status = !text ? '' : find && find.matches > 0 ? `${find.activeMatch} of ${find.matches}` : find ? 'No matches' : ''
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line bg-toolbar px-2" role="search" data-testid="find-bar">
      <Search className="ml-1 size-3.5 shrink-0 text-fg-subtle" aria-hidden />
      <input
        ref={inputRef}
        autoFocus
        aria-label="Find in page"
        placeholder="Find in page"
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          query(event.target.value, true, false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && text) query(text, !event.shiftKey, true)
          if (event.key === 'Escape') closeFindBar()
        }}
        className="h-7 w-64 min-w-0 rounded-md bg-chrome px-2 text-ui outline-none focus:outline-2 focus:outline-ring"
      />
      <span className="min-w-20 px-1 text-label text-fg-muted tabular-nums" data-testid="find-status">
        {status}
      </span>
      <IconButton label="Previous match" shortcut="Shift+Enter" size="icon-sm" disabled={!text} onClick={() => query(text, false, true)}>
        <ChevronUp className="size-4" />
      </IconButton>
      <IconButton label="Next match" shortcut="Enter" size="icon-sm" disabled={!text} onClick={() => query(text, true, true)}>
        <ChevronDown className="size-4" />
      </IconButton>
      <div className="flex-1" />
      <IconButton label="Close find bar" shortcut="Esc" size="icon-sm" onClick={closeFindBar}>
        <X className="size-4" />
      </IconButton>
    </div>
  )
}
