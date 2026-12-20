import { Bookmark, Clock, Film, Heart, Home, MessageCircle, Share2, Store, Users } from 'lucide-react'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { createRng, PEOPLE, relativeTime, SOCIAL_POSTS, swatch, SWATCH_HUES } from './mock-content'
import { MockLink } from './MockLink'
import { Card, MockSiteHeader, PageNavItem, PersonAvatar, type MockPageProps } from './PageChrome'

export function SocialPage(props: MockPageProps) {
  const { account, avatarText, url, title, site } = props
  const base = `https://${site.domain}`
  const path = new URL(url).pathname
  const rng = createRng(`${account.id}|${url}`)
  const authors = rng.sample(PEOPLE, 4)
  const texts = rng.sample(SOCIAL_POSTS, 4)
  const posts = authors.map((author, index) => ({
    author,
    text: texts[index],
    hue: rng.int(360),
    minutes: 2 + rng.int(60 * 30),
    image: index % 2 === 0 ? swatch(rng.pick(SWATCH_HUES)) : null,
    likes: 3 + rng.int(240),
    comments: rng.int(60),
  }))
  const contacts = rng.sample(PEOPLE, 7).map((name) => ({ name, hue: rng.int(360), online: rng.next() > 0.4 }))

  return (
    <div className="min-h-full bg-canvas">
      <MockSiteHeader
        {...props}
        nav={
          <>
            <PageNavItem href={`${base}/`} active={path === '/'}>
              <Home className="inline size-4" />
            </PageNavItem>
            <PageNavItem href={`${base}/watch/`} active={path.startsWith('/watch')}>
              <Film className="inline size-4" />
            </PageNavItem>
            <PageNavItem href={`${base}/marketplace/`} active={path.startsWith('/marketplace')}>
              <Store className="inline size-4" />
            </PageNavItem>
            <PageNavItem href={`${base}/friends/`} active={path.startsWith('/friends')}>
              <Users className="inline size-4" />
            </PageNavItem>
          </>
        }
      />
      <div className="mx-auto grid max-w-[1180px] grid-cols-1 gap-5 px-4 py-4 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_220px]">
        <aside className="hidden flex-col gap-0.5 text-ui lg:flex">
          <div className="flex items-center gap-2.5 rounded-md px-2 py-1.5 font-semibold">
            <AccountAvatar account={account} text={avatarText} size={28} siteBadge={false} />
            <span className="truncate">{account.name}</span>
          </div>
          {(
            [
              [Users, 'Friends', '/friends/'],
              [Clock, 'Memories', '/memories/'],
              [Bookmark, 'Saved', '/saved/'],
              [Store, 'Marketplace', '/marketplace/'],
              [Film, 'Video', '/watch/'],
            ] as const
          ).map(([ItemIcon, label, target]) => (
            <MockLink
              key={label}
              href={`${base}${target}`}
              className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-fg-muted hover:bg-hover hover:text-fg"
            >
              <ItemIcon className="size-5 text-primary" />
              {label}
            </MockLink>
          ))}
        </aside>

        <main className="flex min-w-0 flex-col gap-3">
          <div className="text-caption text-fg-subtle">{title}</div>
          <Card className="flex items-center gap-3 p-3">
            <AccountAvatar account={account} text={avatarText} size={36} siteBadge={false} />
            <div className="flex-1 rounded-full bg-canvas px-4 py-2 text-ui text-fg-subtle">What’s on your mind, {account.name}?</div>
          </Card>
          {posts.map((post, index) => (
            <Card key={index} className="overflow-hidden">
              <div className="flex items-center gap-2.5 px-3 pt-3">
                <PersonAvatar name={post.author} hue={post.hue} />
                <div className="min-w-0">
                  <MockLink
                    href={`${base}/profile/${encodeURIComponent(post.author.toLowerCase().replace(/\s+/gu, '.'))}/`}
                    className="block truncate text-ui font-semibold hover:underline"
                  >
                    {post.author}
                  </MockLink>
                  <div className="text-caption text-fg-subtle">{relativeTime(post.minutes)} · Public</div>
                </div>
              </div>
              <p className="px-3 py-2.5 text-ui leading-relaxed" data-selectable>
                {post.text}
              </p>
              {post.image && <div className="h-44 w-full" style={{ background: post.image }} />}
              <div className="flex items-center gap-5 border-t border-line px-3 py-2 text-label text-fg-muted">
                <span className="flex items-center gap-1.5">
                  <Heart className="size-4" /> {post.likes}
                </span>
                <span className="flex items-center gap-1.5">
                  <MessageCircle className="size-4" /> {post.comments}
                </span>
                <span className="flex items-center gap-1.5">
                  <Share2 className="size-4" /> Share
                </span>
              </div>
            </Card>
          ))}
        </main>

        <aside className="hidden flex-col gap-1 xl:flex">
          <div className="px-2 pb-1 text-label font-semibold text-fg-muted">Contacts</div>
          {contacts.map((contact, index) => (
            <div key={index} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-ui">
              <span className="relative">
                <PersonAvatar name={contact.name} hue={contact.hue} size={28} />
                {contact.online && (
                  <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-canvas bg-[oklch(0.7_0.17_150)]" />
                )}
              </span>
              <span className="truncate">{contact.name}</span>
            </div>
          ))}
        </aside>
      </div>
    </div>
  )
}
