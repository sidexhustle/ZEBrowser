// Browser mock mode only: loaded through a dead branch, never part of the desktop bundle.
import { CloudOff, FileWarning, RotateCw } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { accountSite } from '@core/domain/sites'
import type { Account, BrowserTab, PageTemplate } from '@core/domain/types'
import { templateFor } from '@/mocks/page-catalog'
import { useAvatarTexts } from '@/state/selectors'
import { useWorkspace } from '@/state/workspace-store'
import { PageNavigationContext, type PageNavigation } from './page-navigation'
import { ForumPage } from './ForumPage'
import { GalleryPage, GenericPage, ProfessionalPage } from './OtherPages'
import type { MockPageProps } from './PageChrome'
import { SocialPage } from './SocialPage'
import { StatePanel } from './StatePanel'

const TEMPLATES: Record<PageTemplate, (props: MockPageProps) => React.ReactElement> = {
  social: SocialPage,
  forum: ForumPage,
  gallery: GalleryPage,
  professional: ProfessionalPage,
  generic: GenericPage,
}

/** Mock mode: locally generated pages that imitate the website. */
export function MockTabContent({ account, tab }: { account: Account; tab: BrowserTab }) {
  const { navigate, openTab, reload, saveScroll, goHome } = useWorkspace.getState()
  const avatarTexts = useAvatarTexts()
  const scrollRef = useRef<HTMLDivElement>(null)
  const saveTimer = useRef<number | undefined>(undefined)

  const navigation = useMemo<PageNavigation>(
    () => ({
      navigate: (url) => navigate(account.id, tab.id, url),
      openInNewTab: (url) => openTab(account.id, url, { background: true }),
    }),
    [account.id, tab.id, navigate, openTab],
  )

  // Restore the scroll position of this tab once its page is shown.
  // Only when the page (re)appears, not on every saved scroll position.
  useLayoutEffect(() => {
    const saved =
      (useWorkspace.getState().sessions[account.id]?.tabs.find((item) => item.id === tab.id) as { scrollTop?: number } | undefined)
        ?.scrollTop ?? 0
    if (tab.state === 'ready' && scrollRef.current) scrollRef.current.scrollTop = saved
  }, [tab.state, tab.url, account.id, tab.id])

  // Save a pending scroll position when the page is left (tab or account switch).
  const pendingTop = useRef<number | null>(null)
  useLayoutEffect(
    () => () => {
      window.clearTimeout(saveTimer.current)
      if (pendingTop.current !== null) saveScroll(account.id, tab.id, pendingTop.current)
    },
    [account.id, tab.id, saveScroll],
  )

  let body: ReactNode
  if (tab.state === 'loading') {
    body = <LoadingPage />
  } else if (tab.state === 'invalid-url') {
    body = (
      <StatePanel
        icon={<FileWarning className="size-8" />}
        title="This address is not valid"
        description={`“${tab.url}” is not a web address. Check the spelling, or enter an address like example.com.`}
        testId="state-invalid-url"
      />
    )
  } else if (tab.state === 'unavailable') {
    body = (
      <StatePanel
        icon={<CloudOff className="size-8" />}
        title="This website can’t be reached"
        description={`${tab.url} did not respond. Check your connection or try again later.`}
        action={
          <Button variant="secondary" onClick={() => reload(account.id, tab.id)}>
            <RotateCw /> Try again
          </Button>
        }
        testId="state-unavailable"
      />
    )
  } else if (tab.state === 'crashed') {
    body = (
      <StatePanel
        icon={<FileWarning className="size-8" />}
        title="This page stopped working"
        description="The page crashed. Other tabs and accounts are not affected, and you are still signed in."
        action={
          <div className="flex gap-2">
            <Button onClick={() => reload(account.id, tab.id)}>
              <RotateCw /> Reload page
            </Button>
            <Button variant="secondary" onClick={() => goHome(account.id, tab.id)}>
              Go to home page
            </Button>
          </div>
        }
        testId="state-crashed"
      />
    )
  } else {
    const site = accountSite(account)
    const Template = TEMPLATES[templateFor(site)]
    body = (
      <PageNavigationContext.Provider value={navigation}>
        <Template account={account} site={site} avatarText={avatarTexts.get(account.id) ?? ''} url={tab.url} title={tab.title} />
      </PageNavigationContext.Provider>
    )
  }

  return (
    <div
      ref={scrollRef}
      className="h-full overflow-y-auto"
      data-testid="web-content"
      data-account-id={account.id}
      data-tab-id={tab.id}
      data-state={tab.state}
      onScroll={(event) => {
        if (tab.state !== 'ready') return
        const top = event.currentTarget.scrollTop
        pendingTop.current = top
        window.clearTimeout(saveTimer.current)
        saveTimer.current = window.setTimeout(() => {
          pendingTop.current = null
          saveScroll(account.id, tab.id, top)
        }, 150)
      }}
    >
      {body}
    </div>
  )
}

function LoadingPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-8" aria-busy="true" aria-label="Loading page" data-testid="state-loading">
      <div className="h-6 w-1/3 animate-pulse rounded-md bg-hover" />
      {[0, 1, 2].map((item) => (
        <div key={item} className="flex flex-col gap-2 rounded-lg border border-line p-4">
          <div className="h-4 w-1/2 animate-pulse rounded bg-hover" />
          <div className="h-3 w-full animate-pulse rounded bg-hover" />
          <div className="h-3 w-5/6 animate-pulse rounded bg-hover" />
        </div>
      ))}
    </div>
  )
}
