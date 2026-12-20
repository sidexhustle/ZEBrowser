import { Briefcase, Heart, MapPin, MessageCircle } from 'lucide-react'
import { AccountAvatar } from '@/features/accounts/AccountAvatar'
import { createRng, PEOPLE, SOCIAL_POSTS, swatch, SWATCH_HUES } from './mock-content'
import { MockLink } from './MockLink'
import { Card, MockSiteHeader, PersonAvatar, type MockPageProps } from './PageChrome'

export function GalleryPage(props: MockPageProps) {
  const { account, avatarText, url } = props
  const rng = createRng(`${account.id}|${url}`)
  return (
    <div className="min-h-full bg-canvas">
      <MockSiteHeader {...props} />
      <div className="mx-auto flex max-w-[960px] flex-col gap-5 px-4 py-6">
        <div className="flex items-center gap-6">
          <AccountAvatar account={account} text={avatarText} size={84} siteBadge={false} />
          <div className="flex flex-col gap-1.5">
            <div className="text-heading font-semibold">{account.name}</div>
            <div className="flex gap-5 text-ui text-fg-muted">
              <span>
                <b className="text-fg">{40 + rng.int(400)}</b> posts
              </span>
              <span>
                <b className="text-fg">{(1 + rng.int(90)) / 10}k</b> followers
              </span>
              <span>
                <b className="text-fg">{100 + rng.int(800)}</b> following
              </span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: 12 }, (_, index) => (
            <MockLink
              key={index}
              href={`https://${props.site.domain}/p/${account.id.slice(-4)}${index + 1}/`}
              className="block aspect-square rounded-sm hover:opacity-85"
            >
              <span className="block size-full rounded-sm" style={{ background: swatch(rng.pick(SWATCH_HUES) + index * 7) }} />
            </MockLink>
          ))}
        </div>
      </div>
    </div>
  )
}

export function ProfessionalPage(props: MockPageProps) {
  const { account, avatarText, url } = props
  const rng = createRng(`${account.id}|${url}`)
  return (
    <div className="min-h-full bg-canvas">
      <MockSiteHeader {...props} />
      <div className="mx-auto grid max-w-[1040px] grid-cols-1 gap-4 px-4 py-4 md:grid-cols-[240px_minmax(0,1fr)]">
        <Card className="h-fit overflow-hidden">
          <div className="h-14" style={{ background: swatch(rng.pick(SWATCH_HUES)) }} />
          <div className="-mt-7 flex flex-col items-center gap-1 px-3 pb-3 text-center">
            <AccountAvatar account={account} text={avatarText} size={56} siteBadge={false} />
            <div className="text-title font-semibold">{account.name}</div>
            <div className="text-label text-fg-muted">Product designer · Lisbon</div>
          </div>
        </Card>
        <div className="flex min-w-0 flex-col gap-3">
          {Array.from({ length: 3 }, (_, index) => {
            const author = rng.pick(PEOPLE)
            return (
              <Card key={index} className="p-3">
                <div className="flex items-center gap-2.5">
                  <PersonAvatar name={author} hue={rng.int(360)} />
                  <div>
                    <div className="text-ui font-semibold">{author}</div>
                    <div className="flex items-center gap-1 text-caption text-fg-subtle">
                      <Briefcase className="size-3" /> Hiring · <MapPin className="size-3" /> Remote
                    </div>
                  </div>
                </div>
                <p className="pt-2.5 text-ui leading-relaxed" data-selectable>
                  {rng.pick(SOCIAL_POSTS)}
                </p>
              </Card>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function GenericPage(props: MockPageProps) {
  const { account, url, title } = props
  const rng = createRng(`${account.id}|${url}`)
  return (
    <div className="min-h-full bg-canvas">
      <MockSiteHeader {...props} />
      <div className="mx-auto flex max-w-[760px] flex-col gap-2 px-4 py-5">
        <div className="pb-1 text-title font-semibold">{title}</div>
        {Array.from({ length: 8 }, (_, index) => {
          const author = rng.pick(PEOPLE)
          return (
            <Card key={index} className="flex items-center gap-3 px-3 py-2.5">
              <PersonAvatar name={author} hue={rng.int(360)} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-ui font-semibold">{author}</div>
                <div className="truncate text-label text-fg-muted">{rng.pick(SOCIAL_POSTS)}</div>
              </div>
              {index < 2 ? <Heart className="size-4 text-unread" /> : <MessageCircle className="size-4 text-fg-subtle" />}
            </Card>
          )
        })}
      </div>
    </div>
  )
}
