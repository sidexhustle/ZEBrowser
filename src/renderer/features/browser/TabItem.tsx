import { Volume2, X } from 'lucide-react'
import { useEffect, useRef, type HTMLAttributes, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import type { BrowserTab } from '@core/domain/types'
import { cn } from '@/lib/utils'

interface TabItemProps extends Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'onSelect'> {
  tab: BrowserTab
  active: boolean
  favicon: ReactNode
  /** Small indicator after the title (e.g. the tab is in its own window). */
  marker?: ReactNode
  /** Lets a context menu wrap the tab (Radix `asChild`). */
  ref?: Ref<HTMLDivElement>
  onSelect: () => void
  onClose: () => void
  /** Layout-specific container classes (size, padding, colours for active/inactive). */
  className: string
  /** "active-or-hover": close button always on the active tab; "hover": only on hover. */
  closeMode: 'active-or-hover' | 'hover' | 'hover-collapse'
  closeClassName?: string
}

/**
 * One browser tab. The tab itself is a real button (role="tab"); the close button is a
 * sibling (not nested), reachable with the mouse or the Delete key. The active tab is
 * scrolled into view, e.g. after switching back to an account or opening a new tab.
 */
export function TabItem({
  tab,
  active,
  favicon,
  marker,
  onSelect,
  onClose,
  className,
  closeMode,
  closeClassName,
  ref: rootRef,
  ...rest
}: TabItemProps) {
  const ref = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])

  const closeVisibility =
    closeMode === 'hover-collapse'
      ? active
        ? 'flex'
        : 'hidden group-hover:flex'
      : closeMode === 'active-or-hover' && active
        ? 'opacity-100'
        : 'opacity-0 group-hover:opacity-100'

  return (
    <div
      {...rest}
      ref={rootRef}
      role="presentation"
      data-tab-id={tab.id}
      onAuxClick={(event) => event.button === 1 && onClose()}
      className={cn('group relative flex min-w-0 items-center', className)}
    >
      <button
        ref={ref}
        type="button"
        role="tab"
        aria-selected={active}
        tabIndex={active ? 0 : -1}
        title={tab.title}
        onClick={onSelect}
        onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
          if (event.key === 'Delete') {
            event.preventDefault()
            const list = event.currentTarget.closest('[role="tablist"]')
            onClose()
            // Keep keyboard focus in the tab list (on the tab that becomes active).
            requestAnimationFrame(() => list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus())
          }
        }}
        className="flex h-full min-w-0 flex-1 items-center gap-2 text-left"
      >
        {favicon}
        <span className="min-w-0 flex-1 truncate">{tab.title}</span>
        {marker}
        {tab.audible && <Volume2 aria-label="Playing audio" className="size-3.5 shrink-0 text-audio" />}
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Close ${tab.title}`}
        title="Close tab (Delete)"
        onClick={onClose}
        className={cn(
          'size-5 shrink-0 items-center justify-center rounded-sm text-fg-muted hover:bg-pressed hover:text-fg',
          closeMode === 'hover-collapse' ? '' : 'flex',
          closeVisibility,
          closeClassName,
        )}
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
