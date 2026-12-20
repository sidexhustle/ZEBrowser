/** Deterministic pseudo-random content so screenshots and reviews are repeatable. */

function hashString(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export interface Rng {
  next: () => number
  int: (max: number) => number
  pick: <T>(items: readonly T[]) => T
  /** Up to `count` distinct items in random order. */
  sample: <T>(items: readonly T[], count: number) => T[]
}

export function createRng(seed: string): Rng {
  let state = hashString(seed) || 1
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (max) => Math.floor(next() * max),
    pick: (items) => items[Math.floor(next() * items.length)],
    sample: (items, count) => {
      const pool = [...items]
      for (let index = pool.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(next() * (index + 1))
        ;[pool[index], pool[swap]] = [pool[swap], pool[index]]
      }
      return pool.slice(0, count)
    },
  }
}

/** Human-friendly relative time for mock posts. */
export function relativeTime(minutes: number): string {
  if (minutes < 2) return 'Just now'
  if (minutes < 60) return `${minutes} min`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h`
  return minutes < 48 * 60 ? 'Yesterday' : `${Math.floor(minutes / (24 * 60))} days`
}

/** Muted, theme-aware placeholder colour for mock images. */
export function swatch(hue: number): string {
  return `color-mix(in oklch, oklch(0.62 0.08 ${hue}) 42%, var(--canvas))`
}

export const PEOPLE = [
  'Sam Carter',
  'Léa Martin',
  'Jonas Becker',
  'Sofia Rossi',
  'Mateo García',
  'Chloé Dubois',
  'Noah Fischer',
  'Emma Larsen',
  'Alex Morgan',
  'Priya Raman',
  'Daniel Weber',
  'Northwind Studio',
] as const

export const SOCIAL_POSTS = [
  'Anyone up for a book café this weekend? I just found a really quiet place downtown.',
  'Just finished migrating our team wiki. Took longer than expected, but search finally works.',
  'Selling a 27-inch monitor, 8 months of warranty left. Pick-up preferred.',
  'Photos from the mountain trip are up — the weather was perfect for once.',
  'Our team is hiring two more frontend developers, React and TypeScript preferred.',
  'Reminder: community meetup moved to Thursday 7 PM. Same place, bring a friend.',
  'Has anyone tried a low-profile mechanical keyboard? Is it tiring for long typing sessions?',
  'New recipe night: crêpes with a crispy twist. Recipe in the comments.',
] as const

export const FORUM_REPLIES = [
  'In my experience it is worth waiting a few more weeks; prices usually drop a little at the end of the year.',
  'Check the power supply first — with a weak one no upgrade will be stable.',
  'I have used this one for two years now: it runs cool and has had no real problems.',
  'Could you post your current configuration and your budget?',
  'Waiting for real-world reviews; the sponsored ones all read the same.',
  'Exactly: invest regularly and do not go all-in on rumours.',
  'What a nice corner — could you share the name and address of the café?',
  'I would split the problem up and try one step at a time; the bug is easier to find that way.',
] as const

export const FORUM_THREADS = [
  'DDR5 RAM deals at the end of the year',
  'PC build advice: mid-range budget for light design work',
  'Questions about investing in stocks in 2027 as a beginner',
  'Review: mid-range noise-cancelling headphones',
  'Tips for renting near the city centre',
  'Sharing a learning path for web development',
  'Gold price today — live updates',
  'Show off your desk setup at the end of the year',
  'Office laptops with great battery life on a budget',
  'Weekend movie discussion',
] as const

export const SWATCH_HUES = [40, 150, 230, 90, 300, 200, 20, 120] as const
