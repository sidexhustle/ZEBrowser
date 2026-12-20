import { cn } from '@/lib/utils'
import type { Account } from '@core/domain/types'
import { accountSite } from '@core/domain/sites'
import { SiteIcon } from './SiteIcon'

interface AccountAvatarProps {
  account: Account
  /** Initials or custom short text (see useAvatarTexts). */
  text: string
  size: number
  /** Shows the website badge in the bottom-right corner. */
  siteBadge?: boolean
  sleeping?: boolean
  className?: string
}

/**
 * Primary identity of an account: personal avatar (uploaded image or initials on the
 * account colour) with a small website badge, so accounts of the same site differ.
 * The badge ring uses --avatar-ring so it blends with whatever surface it sits on.
 */
export function AccountAvatar({ account, text, size, siteBadge = true, sleeping, className }: AccountAvatarProps) {
  const badgeSize = Math.max(10, Math.round(size * 0.5))
  return (
    <span className={cn('relative inline-flex shrink-0', className)} style={{ width: size, height: size }}>
      {account.avatar.kind === 'image' ? (
        <img
          src={account.avatar.src}
          alt=""
          draggable={false}
          className={cn('size-full rounded-full object-cover', sleeping && 'opacity-55 grayscale')}
        />
      ) : (
        <span
          className={cn(
            'flex size-full items-center justify-center rounded-full font-semibold leading-none text-white',
            sleeping && 'opacity-55 grayscale',
          )}
          style={{ background: `var(--acc-${account.color})`, fontSize: Math.round(size * (text.length > 1 ? 0.38 : 0.46)) }}
        >
          {text}
        </span>
      )}
      {siteBadge && (
        <SiteIcon
          site={accountSite(account)}
          size={badgeSize}
          className="absolute -right-1 -bottom-1 shadow-[0_0_0_2px_var(--avatar-ring,var(--sidebar))]"
        />
      )}
    </span>
  )
}
