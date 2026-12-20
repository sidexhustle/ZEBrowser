import { DEFAULT_SETTINGS, SIDEBAR_WIDTH, type AppSettings } from './types'

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Builds valid settings from stored or imported values. Unknown keys are ignored and missing or
 * invalid values fall back to defaults, so settings added in later versions never break old data.
 */
export function normalizeSettings(raw: unknown): AppSettings {
  if (!isObject(raw)) return { ...DEFAULT_SETTINGS }
  return {
    adblock: typeof raw.adblock === 'boolean' ? raw.adblock : DEFAULT_SETTINGS.adblock,
    sleepAfterMinutes:
      typeof raw.sleepAfterMinutes === 'number' &&
      Number.isInteger(raw.sleepAfterMinutes) &&
      raw.sleepAfterMinutes >= 0 &&
      raw.sleepAfterMinutes <= 1440
        ? raw.sleepAfterMinutes
        : DEFAULT_SETTINGS.sleepAfterMinutes,
    notifications: typeof raw.notifications === 'boolean' ? raw.notifications : DEFAULT_SETTINGS.notifications,
    badgeStyle: raw.badgeStyle === 'dot' ? 'dot' : 'count',
    startup: raw.startup === 'first-account' ? 'first-account' : 'last-account',
    theme: raw.theme === 'light' ? 'light' : 'dark',
    sidebarWidth:
      typeof raw.sidebarWidth === 'number' && Number.isFinite(raw.sidebarWidth)
        ? Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, raw.sidebarWidth)))
        : DEFAULT_SETTINGS.sidebarWidth,
    savePasswords: typeof raw.savePasswords === 'boolean' ? raw.savePasswords : DEFAULT_SETTINGS.savePasswords,
    bookmarksBar: typeof raw.bookmarksBar === 'boolean' ? raw.bookmarksBar : DEFAULT_SETTINGS.bookmarksBar,
  }
}
