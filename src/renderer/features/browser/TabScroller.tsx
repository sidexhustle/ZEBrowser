import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { onTabListKeyDown } from './tablist-keyboard'
import { useScrollFade } from './useScrollFade'

/** Horizontal tab list: overflow fade, mouse-wheel scrolling and arrow-key navigation. */
export function TabScroller({ className, label, children }: { className?: string; label: string; children: ReactNode }) {
  const { ref, style, overflowing } = useScrollFade<HTMLDivElement>('x')
  return (
    <div
      ref={ref}
      role="tablist"
      aria-label={label}
      aria-orientation="horizontal"
      data-testid="tab-list"
      data-overflow={overflowing ? 'true' : undefined}
      onKeyDown={(event) => onTabListKeyDown(event, 'horizontal')}
      className={cn('min-w-0 overflow-x-auto [scrollbar-width:none]', className)}
      style={style}
    >
      {children}
    </div>
  )
}
