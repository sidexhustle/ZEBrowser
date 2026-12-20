import { useContext, type ReactNode } from 'react'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { cn } from '@/lib/utils'
import { PageNavigationContext } from './page-navigation'

/**
 * Link inside a mock page. Click navigates the tab; Ctrl+click or middle-click opens a
 * background tab in the same account; right-click offers "Open link in new tab".
 */
export function MockLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const { navigate, openInNewTab } = useContext(PageNavigationContext)
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <a
          href={href}
          className={cn('cursor-pointer', className)}
          onClick={(event) => {
            event.preventDefault()
            if (event.ctrlKey || event.metaKey || event.shiftKey) openInNewTab(href)
            else navigate(href)
          }}
          onAuxClick={(event) => {
            if (event.button === 1) {
              event.preventDefault()
              openInNewTab(href)
            }
          }}
        >
          {children}
        </a>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onSelect={() => openInNewTab(href)}>Open link in new tab</ContextMenuItem>
        <ContextMenuItem onSelect={() => navigate(href)}>Open link</ContextMenuItem>
        <ContextMenuItem onSelect={() => void navigator.clipboard?.writeText(href)}>Copy link address</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
