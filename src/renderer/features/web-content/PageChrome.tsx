import { Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { MockLink } from './MockLink'
import type { Account, SiteProfile } from '@core/domain/types'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { SiteIcon } from '@/features/accounts/SiteIcon'

export interface MockPageProps {
  account: Account
  site: SiteProfile
  avatarText: string
  url: string
  title: string
}

/** Header shared by mock pages: site identity, search, and the signed-in account. */
export function MockSiteHeader({ account, site, avatarText, nav }: MockPageProps & { nav?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex h-12 items-center gap-3 border-b border-line bg-raised px-4">
      <SiteIcon site={site} size={24} />
      <span className="text-title font-semibold">{site.name}</span>
      <span className="rounded-sm bg-mock px-1.5 text-caption font-semibold text-mock-fg">MOCK</span>
      <div className="ml-3 hidden h-8 w-64 items-center gap-2 rounded-full bg-canvas px-3 text-label text-fg-subtle lg:flex">
        <Search className="size-3.5" /> Search {site.name}
      </div>
      <nav className="ml-auto hidden items-center gap-1 text-label text-fg-muted md:flex">{nav}</nav>
      <div className="ml-auto flex items-center gap-2 md:ml-3" data-testid="page-identity">
        <AccountAvatar account={account} text={avatarText} size={26} siteBadge={false} />
        <span className="max-w-40 truncate text-label font-semibold">{account.name}</span>
      </div>
    </header>
  )
}

export function PageNavItem({ children, active, href }: { children: ReactNode; active?: boolean; href: string }) {
  return (
    <MockLink
      href={href}
      className={
        active ? 'rounded-md bg-selected px-2.5 py-1 font-semibold text-fg' : 'rounded-md px-2.5 py-1 hover:bg-hover hover:text-fg'
      }
    >
      {children}
    </MockLink>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-lg border border-line bg-raised ${className}`}>{children}</section>
}

export function PersonAvatar({ name, size = 36, hue }: { name: string; size?: number; hue: number }) {
  const initials = name
    .split(' ')
    .slice(-2)
    .map((part) => part.charAt(0))
    .join('')
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.36, background: `oklch(0.6 0.1 ${hue})` }}
    >
      {initials}
    </span>
  )
}
