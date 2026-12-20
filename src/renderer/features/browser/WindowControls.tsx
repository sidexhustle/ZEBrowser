import { Minus, Square, X } from 'lucide-react'
import { cn } from '@/lib/utils'

const NOTE = 'Placeholder — in the desktop app Windows draws these buttons'

/**
 * Space reserved for the native Windows caption buttons (frameless window with a
 * title-bar overlay in Electron). The prototype draws non-functional placeholders.
 */
export function WindowControls({ height, visible = true, className }: { height: number; visible?: boolean; className?: string }) {
  return (
    <div
      className={cn('flex shrink-0 items-stretch self-start', className)}
      style={{ width: 'var(--caption-w)', height }}
      aria-hidden
      title={NOTE}
    >
      {visible &&
        [Minus, Square, X].map((Icon, index) => (
          <span
            key={index}
            className={cn(
              'flex flex-1 items-center justify-center text-fg-muted',
              index === 2 ? 'hover:bg-[#c42b1c] hover:text-white' : 'hover:bg-hover',
            )}
          >
            <Icon strokeWidth={1.5} style={{ width: index === 1 ? 10 : 14, height: index === 1 ? 10 : 14 }} />
          </span>
        ))}
    </div>
  )
}
