import { ChevronRight, MessageSquare, Reply, ThumbsUp } from 'lucide-react'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { createRng, FORUM_REPLIES, FORUM_THREADS, PEOPLE } from './mock-content'
import { MockLink } from './MockLink'
import { Card, MockSiteHeader, PageNavItem, PersonAvatar, type MockPageProps } from './PageChrome'

export function ForumPage(props: MockPageProps) {
  const { account, avatarText, url, title, site } = props
  const base = `https://${site.domain}`
  const rng = createRng(`${account.id}|${url}`)
  const isThread = url.includes('/comments/')

  return (
    <div className="min-h-full bg-canvas">
      <MockSiteHeader
        {...props}
        nav={
          <>
            <PageNavItem href={`${base}/`} active={!url.includes('/new/') && !url.includes('/search')}>
              Forums
            </PageNavItem>
            <PageNavItem href={`${base}/new/`} active={url.includes('/new/')}>
              New posts
            </PageNavItem>
            <PageNavItem href={`${base}/search/`} active={url.includes('/search')}>
              Search
            </PageNavItem>
          </>
        }
      />
      <div className="mx-auto flex max-w-[1080px] flex-col gap-3 px-4 py-4">
        <div className="flex items-center gap-1 text-label text-fg-subtle">
          <MockLink href={`${base}/`} className="hover:underline">
            Forums
          </MockLink>{' '}
          <ChevronRight className="size-3" /> {isThread ? 'Computers' : 'Category'}
          <ChevronRight className="size-3" /> <span className="truncate text-fg-muted">{title}</span>
        </div>
        <h1 className="text-[20px] leading-7 font-semibold" data-selectable>
          {title}
        </h1>

        {isThread ? (
          Array.from({ length: 4 }, (_, index) => {
            const isOwn = index === 2
            const author = isOwn ? account.name : rng.pick(PEOPLE)
            return (
              <Card key={index} className="grid grid-cols-[140px_minmax(0,1fr)] overflow-hidden">
                <div className="flex flex-col items-center gap-1.5 border-r border-line bg-hover p-3 text-center">
                  {isOwn ? (
                    <AccountAvatar account={account} text={avatarText} size={44} siteBadge={false} />
                  ) : (
                    <PersonAvatar name={author} hue={rng.int(360)} size={44} />
                  )}
                  <span className="w-full truncate text-label font-semibold text-primary">{author}</span>
                  <span className="text-caption text-fg-subtle">{isOwn ? 'You' : 'Member'}</span>
                </div>
                <div className="flex min-w-0 flex-col gap-2 p-3">
                  <div className="text-caption text-fg-subtle">
                    Yesterday at {10 + rng.int(12)}:{String(rng.int(60)).padStart(2, '0')} · #{index + 1}
                  </div>
                  <p className="text-ui leading-relaxed" data-selectable>
                    {rng.pick(FORUM_REPLIES)} {rng.pick(FORUM_REPLIES)}
                  </p>
                  <div className="mt-auto flex gap-4 pt-1 text-label text-fg-subtle">
                    <span className="flex items-center gap-1">
                      <ThumbsUp className="size-3.5" /> Like
                    </span>
                    <span className="flex items-center gap-1">
                      <Reply className="size-3.5" /> Reply
                    </span>
                  </div>
                </div>
              </Card>
            )
          })
        ) : (
          <Card className="divide-y divide-line">
            {Array.from({ length: 9 }, (_, index) => {
              const author = rng.pick(PEOPLE)
              const thread = rng.pick(FORUM_THREADS)
              const slug = thread
                .normalize('NFD')
                .replace(/\p{M}/gu, '')
                .toLowerCase()
                .replace(/[^a-z0-9]+/gu, '-')
                .replace(/^-|-$/gu, '')
              return (
                <div key={index} className="flex items-center gap-3 px-3 py-2.5">
                  <PersonAvatar name={author} hue={rng.int(360)} size={32} />
                  <div className="min-w-0 flex-1">
                    <MockLink
                      href={`${base}/c/discussion/comments/${slug}_${912000 + index * 37}/`}
                      className="block truncate text-ui font-semibold hover:text-primary hover:underline"
                    >
                      {thread}
                    </MockLink>
                    <div className="text-caption text-fg-subtle">
                      {author} · Dec {1 + rng.int(28)}
                    </div>
                  </div>
                  <div className="hidden w-28 text-right text-caption text-fg-subtle sm:block">
                    <div className="flex items-center justify-end gap-1">
                      <MessageSquare className="size-3" /> {rng.int(900)}
                    </div>
                    <div>{(rng.int(90) + 1) * 100} views</div>
                  </div>
                </div>
              )
            })}
          </Card>
        )}
      </div>
    </div>
  )
}
