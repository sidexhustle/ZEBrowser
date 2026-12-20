import {
  BriefcaseBusiness,
  Camera,
  Clapperboard,
  Gamepad2,
  Globe,
  MessageCircle,
  MessagesSquare,
  Music,
  Newspaper,
  ShoppingBag,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SiteIconKey, SiteProfile } from '@core/domain/types'

const ICONS: Record<SiteIconKey, LucideIcon> = {
  users: Users,
  messages: MessagesSquare,
  camera: Camera,
  briefcase: BriefcaseBusiness,
  globe: Globe,
  shopping: ShoppingBag,
  newspaper: Newspaper,
  video: Clapperboard,
  mail: MessageCircle,
  gamepad: Gamepad2,
  music: Music,
}

interface SiteIconProps {
  site: SiteProfile
  /** Outer size in px. */
  size?: number
  className?: string
}

/** Mock favicon / site badge: generic glyph on the site's colour (no brand assets). */
export function SiteIcon({ site, size = 16, className }: SiteIconProps) {
  const Icon = ICONS[site.icon]
  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 items-center justify-center text-white', className)}
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(3, Math.round(size * 0.28)),
        background: `var(--acc-${site.color})`,
      }}
    >
      <Icon strokeWidth={2.4} style={{ width: Math.round(size * 0.62), height: Math.round(size * 0.62) }} />
    </span>
  )
}
