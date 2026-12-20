import { Moon, Volume2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useWorkspace } from '@/state/workspace-store'
import { formatCount, type AudioIndicator as AudioState } from '@core/domain/identity'

interface UnreadBadgeProps {
  count: number
  activity?: boolean
  /** "pill" = filled count; "text" = coloured number without background (dense layouts). */
  variant?: 'pill' | 'text'
  className?: string
}

/** Direct notifications show a count; indirect activity shows a small dot. */
export function UnreadBadge({ count, activity, variant = 'pill', className }: UnreadBadgeProps) {
  const badgeStyle = useWorkspace((state) => state.settings.badgeStyle)
  if (count > 0 && badgeStyle === 'dot') {
    return <span aria-label={`${count} unread`} className={cn('inline-block size-2 rounded-full bg-unread', className)} />
  }
  if (count > 0) {
    const label = `${count} unread notification${count === 1 ? '' : 's'}`
    if (variant === 'text') {
      return (
        <span aria-label={label} className={cn('text-caption font-semibold text-unread tabular-nums', className)}>
          {formatCount(count)}
        </span>
      )
    }
    return (
      <span
        aria-label={label}
        className={cn(
          'inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-unread px-1 text-[10.5px] leading-none font-semibold text-unread-fg tabular-nums',
          className,
        )}
      >
        {formatCount(count)}
      </span>
    )
  }
  if (activity) {
    return <span aria-label="New activity" className={cn('inline-block size-1.5 rounded-full bg-primary', className)} />
  }
  return null
}

export function AudioIndicator({ audio, size = 14, className }: { audio: AudioState; size?: number; className?: string }) {
  if (audio === 'playing') {
    return <Volume2 aria-label="Playing audio" className={cn('shrink-0 text-audio', className)} style={{ width: size, height: size }} />
  }
  return null
}

export function SleepIndicator({ size = 13, className }: { size?: number; className?: string }) {
  return <Moon aria-label="Sleeping" className={cn('shrink-0 text-sleep', className)} style={{ width: size, height: size }} />
}
