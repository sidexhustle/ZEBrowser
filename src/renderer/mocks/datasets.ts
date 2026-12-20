import { getSite } from '@core/domain/sites'
import { DEFAULT_SETTINGS, type Account, type AccountColor, type AccountGroup, type AccountId } from '@core/domain/types'
import { createTab, type MockSession, type MockSnapshot, type MockTab } from './mock-navigation'
import duskAvatar from './avatars/dusk.svg'
import fernAvatar from './avatars/fern.svg'
import tideAvatar from './avatars/tide.svg'

/** Synthetic data only — no real accounts, people or credentials. */

interface TabSeed {
  path: string
  title: string
  audible?: boolean
}

interface AccountSeed {
  id: AccountId
  name: string
  siteId: string
  color: AccountColor
  avatar?: Account['avatar']
  tabs: TabSeed[]
  activeTab?: number
  unread?: number
  activity?: boolean
  sleeping?: boolean
  neverSleep?: boolean
  notifications?: Account['notifications']
}

interface GroupSeed {
  id: string
  name: string
  collapsed?: boolean
  accounts: AccountSeed[]
}

const BASE_TIME = Date.UTC(2026, 11, 18, 9, 0, 0)

function buildTab(accountId: AccountId, index: number, domain: string, seed: TabSeed): MockTab {
  const url = `https://${domain}${seed.path}`
  return { ...createTab(`${accountId}~t${index + 1}`, { url, title: seed.title }), audible: seed.audible ?? false }
}

export function buildWorkspace(groupSeeds: GroupSeed[], activeAccountId: AccountId): MockSnapshot {
  const groups: AccountGroup[] = []
  const accounts: Account[] = []
  const sessions: Record<AccountId, MockSession> = {}

  groupSeeds.forEach((groupSeed) => {
    groups.push({ id: groupSeed.id, name: groupSeed.name, collapsed: groupSeed.collapsed ?? false })
    groupSeed.accounts.forEach((seed, accountIndex) => {
      const site = getSite(seed.siteId)
      accounts.push({
        id: seed.id,
        groupId: groupSeed.id,
        siteId: site.id,
        name: seed.name,
        homeUrl: `https://${site.domain}/`,
        color: seed.color,
        avatar: seed.avatar ?? { kind: 'initials' },
        neverSleep: seed.neverSleep ?? false,
        notifications: seed.notifications ?? 'all',
      })
      const tabs = seed.tabs.map((tabSeed, index) => buildTab(seed.id, index, site.domain, tabSeed))
      sessions[seed.id] = {
        accountId: seed.id,
        sleeping: seed.sleeping ?? false,
        waking: false,
        tabs,
        activeTabId: tabs[seed.activeTab ?? 0]?.id ?? null,
        closedTabs: [],
        unread: seed.unread ?? 0,
        activity: seed.activity ?? false,
        lastActiveAt: BASE_TIME - (accountIndex + 1) * 7 * 60_000,
      }
    })
  })

  return { groups, accounts, sessions, activeAccountId, settings: { ...DEFAULT_SETTINGS }, blockedCount: 1284 }
}

const SOCIAL_TABS = {
  feed: { path: '/', title: 'Home' },
  marketplace: { path: '/marketplace/', title: 'Marketplace' },
  messages: { path: '/messages/t/', title: 'Messages' },
  group: { path: '/groups/city-devs/', title: 'City Developers | Group' },
  notifications: { path: '/notifications/', title: 'Notifications' },
  pages: { path: '/pages/manage/', title: 'Manage Pages' },
  ads: { path: '/adsmanager/', title: 'Ads Manager · Campaigns' },
  live: { path: '/gaming/live/', title: 'Gaming · Live stream', audible: true },
  watch: { path: '/watch/', title: 'Watch' },
} satisfies Record<string, TabSeed>

/** Demo community forum on a reserved example domain (shown with the forum mock page). */
const FORUM_SITE = 'custom:forum.example'

const FORUM_TABS = {
  home: { path: '/', title: 'Community forum' },
  news: { path: '/c/worldnews/', title: 'World news' },
  ram: { path: '/c/buildapc/comments/ddr5_ram_deals/', title: 'DDR5 RAM deals at the end of the year' },
  build: { path: '/c/buildapc/', title: 'PC build advice' },
  stocks: { path: '/c/investing/comments/stocks_2027/', title: 'Questions about investing in stocks in 2027' },
  gold: { path: '/c/investing/comments/gold_price_today/', title: 'Gold price today — live updates' },
  music: { path: '/c/music/comments/weekend_chill/', title: 'Weekend chill music ♪', audible: true },
  movies: { path: '/c/movies/', title: 'Movies' },
  chat: { path: '/c/casualconversation/', title: 'Casual conversation™' },
  bookmarks: { path: '/user/me/saved/', title: 'Saved' },
} satisfies Record<string, TabSeed>

/** Default dataset: 15 accounts in 3 groups with a realistic mix of states. */
export function createDefaultWorkspace(): MockSnapshot {
  return buildWorkspace(
    [
      {
        id: 'g-social',
        name: 'Social',
        accounts: [
          {
            id: 'so-personal',
            name: 'Personal',
            siteId: 'x',
            color: 'blue',
            avatar: { kind: 'image', src: duskAvatar },
            tabs: [SOCIAL_TABS.feed, SOCIAL_TABS.marketplace, SOCIAL_TABS.messages, SOCIAL_TABS.group],
            unread: 3,
          },
          {
            id: 'so-business',
            name: 'Business',
            siteId: 'x',
            color: 'teal',
            tabs: [SOCIAL_TABS.pages, SOCIAL_TABS.ads, SOCIAL_TABS.messages],
            unread: 12,
          },
          {
            id: 'so-marketplace',
            name: 'Marketplace',
            siteId: 'x',
            color: 'amber',
            tabs: [SOCIAL_TABS.marketplace, SOCIAL_TABS.messages],
            activity: true,
          },
          { id: 'so-gaming', name: 'Gaming', siteId: 'x', color: 'violet', tabs: [SOCIAL_TABS.live, SOCIAL_TABS.feed] },
          {
            id: 'so-community',
            name: 'Community',
            siteId: 'x',
            color: 'green',
            tabs: [SOCIAL_TABS.group, SOCIAL_TABS.notifications],
            sleeping: true,
          },
          { id: 'so-secondary', name: 'Secondary', siteId: 'x', color: 'slate', tabs: [SOCIAL_TABS.feed], sleeping: true },
        ],
      },
      {
        id: 'g-forum',
        name: 'Forum',
        accounts: [
          {
            id: 'fo-main',
            name: 'Main',
            siteId: FORUM_SITE,
            color: 'red',
            avatar: { kind: 'image', src: tideAvatar },
            tabs: [FORUM_TABS.home, FORUM_TABS.ram, FORUM_TABS.chat],
            unread: 5,
          },
          {
            id: 'fo-technology',
            name: 'Technology',
            siteId: FORUM_SITE,
            color: 'cyan',
            tabs: [FORUM_TABS.build, FORUM_TABS.ram, FORUM_TABS.news],
            activity: true,
          },
          {
            id: 'fo-investment',
            name: 'Investment',
            siteId: FORUM_SITE,
            color: 'lime',
            tabs: [FORUM_TABS.stocks, FORUM_TABS.gold],
            unread: 1,
          },
          {
            id: 'fo-entertainment',
            name: 'Entertainment',
            siteId: FORUM_SITE,
            color: 'pink',
            tabs: [FORUM_TABS.music, FORUM_TABS.movies],
          },
          { id: 'fo-discussion', name: 'Discussion', siteId: FORUM_SITE, color: 'indigo', tabs: [FORUM_TABS.chat], sleeping: true },
          { id: 'fo-secondary', name: 'Secondary', siteId: FORUM_SITE, color: 'orange', tabs: [FORUM_TABS.bookmarks] },
        ],
      },
      {
        id: 'g-other',
        name: 'Other sites',
        accounts: [
          {
            id: 'ig-creator',
            name: 'Creator',
            siteId: 'instagram',
            color: 'pink',
            avatar: { kind: 'image', src: fernAvatar },
            tabs: [
              { path: '/', title: 'Instagram' },
              { path: '/direct/inbox/', title: 'Inbox • Direct' },
            ],
            activity: true,
          },
          {
            id: 'ig-personal',
            name: 'Personal',
            siteId: 'instagram',
            color: 'orange',
            tabs: [{ path: '/explore/', title: 'Explore' }],
            sleeping: true,
          },
          {
            id: 'li-work',
            name: 'Work profile',
            siteId: 'linkedin',
            color: 'blue',
            tabs: [
              { path: '/feed/', title: 'Feed | LinkedIn' },
              { path: '/jobs/', title: 'Jobs | LinkedIn' },
            ],
            unread: 2,
          },
        ],
      },
    ],
    'so-personal',
  )
}

const STRESS_COLORS: AccountColor[] = [
  'blue',
  'teal',
  'amber',
  'violet',
  'green',
  'red',
  'cyan',
  'lime',
  'pink',
  'indigo',
  'orange',
  'slate',
]

function stressAccounts(prefix: string, siteId: string, names: string[], tabs: TabSeed[], offset: number): AccountSeed[] {
  return names.map((name, index) => {
    const n = index + offset
    return {
      id: `${prefix}-${index + 1}`,
      name,
      siteId,
      color: STRESS_COLORS[n % STRESS_COLORS.length],
      tabs: tabs.slice(0, 1 + (n % Math.max(1, tabs.length))),
      unread: n % 4 === 0 ? (n * 7) % 23 : 0,
      activity: n % 5 === 2,
      sleeping: n % 3 === 2,
    }
  })
}

/** Stress dataset: 38 accounts in 8 groups, including long and accented names. */
export function createStressWorkspace(): MockSnapshot {
  const socialTabs = [
    SOCIAL_TABS.feed,
    SOCIAL_TABS.marketplace,
    SOCIAL_TABS.messages,
    SOCIAL_TABS.group,
    SOCIAL_TABS.notifications,
    SOCIAL_TABS.watch,
  ]
  const forumTabs = [FORUM_TABS.home, FORUM_TABS.ram, FORUM_TABS.chat, FORUM_TABS.build, FORUM_TABS.news]
  const workspace = buildWorkspace(
    [
      {
        id: 'g-social',
        name: 'Social',
        accounts: stressAccounts(
          'so',
          'x',
          [
            'Personal',
            'Business',
            'Marketplace',
            'Gaming',
            'Community',
            'Secondary',
            'Marketplace — downtown electronics resale',
            'Jean-Luc Péron — secondary account no. 2',
          ],
          socialTabs,
          0,
        ),
      },
      {
        id: 'g-forum',
        name: 'Forum',
        accounts: stressAccounts(
          'fo',
          FORUM_SITE,
          ['Main', 'Technology', 'Investment', 'Entertainment', 'Discussion', 'Secondary', 'Daily news digest', 'PC build advice'],
          forumTabs,
          3,
        ),
      },
      {
        id: 'g-instagram',
        name: 'Instagram',
        accounts: stressAccounts(
          'ig',
          'instagram',
          ['Creator', 'Personal', 'Shop lookbook', 'Travel diary'],
          [
            { path: '/', title: 'Instagram' },
            { path: '/direct/inbox/', title: 'Inbox • Direct' },
          ],
          1,
        ),
      },
      {
        id: 'g-linkedin',
        name: 'LinkedIn',
        accounts: stressAccounts(
          'li',
          'linkedin',
          ['Work profile', 'Recruiting', 'Company page'],
          [{ path: '/feed/', title: 'Feed | LinkedIn' }],
          2,
        ),
      },
      {
        id: 'g-shops',
        name: 'eBay shops',
        accounts: stressAccounts(
          'sp',
          'ebay',
          ['Shop Crème Brûlée 1', 'Shop Crème Brûlée 2', 'Phone Accessories Shop', 'Women’s Fashion Shop'],
          [
            { path: '/sh/ord', title: 'Orders | Seller Hub' },
            { path: '/sh/messages', title: 'Messages' },
          ],
          4,
        ),
      },
      {
        id: 'g-chat',
        name: 'Chat',
        accounts: stressAccounts(
          'ch',
          'custom:chat.example.com',
          ['Family', 'Work', 'University friends'],
          [{ path: '/', title: 'Chat' }],
          5,
        ),
      },
      {
        id: 'g-x',
        name: 'X',
        accounts: stressAccounts('x', 'x', ['News reader', 'Tech alerts', 'Brand monitor'], [{ path: '/home', title: 'Home / X' }], 6),
      },
      {
        id: 'g-testing',
        name: 'Testing & QA — very long group name for layout checks',
        accounts: stressAccounts(
          'qa',
          'x',
          [
            'Customer support (night shift, weekend rota)',
            'QA 1',
            'QA 2',
            'QA 3',
            'Regression test account with an extremely long descriptive name',
          ],
          socialTabs,
          7,
        ),
      },
    ],
    'so-1',
  )
  // The active account has many tabs to exercise tab overflow.
  const manyTabs: TabSeed[] = [
    SOCIAL_TABS.feed,
    SOCIAL_TABS.marketplace,
    SOCIAL_TABS.messages,
    SOCIAL_TABS.group,
    SOCIAL_TABS.notifications,
    SOCIAL_TABS.watch,
    { path: '/events/', title: 'Events' },
    { path: '/memories/', title: 'Memories' },
    { path: '/saved/', title: 'Saved items' },
    SOCIAL_TABS.pages,
    SOCIAL_TABS.ads,
    { path: '/friends/', title: 'Friends' },
    { path: '/settings/', title: 'Settings & privacy' },
    { path: '/marketplace/item/7731/', title: '27-inch 2K monitor — 8 months of warranty left' },
  ]
  const active = workspace.sessions['so-1']
  active.sleeping = false
  active.tabs = manyTabs.map((seed, index) => buildTab('so-1', index, 'x.com', seed))
  active.activeTabId = active.tabs[2].id
  return workspace
}

export type DatasetId = 'default' | 'stress'

export function createWorkspace(dataset: DatasetId): MockSnapshot {
  return dataset === 'stress' ? createStressWorkspace() : createDefaultWorkspace()
}
