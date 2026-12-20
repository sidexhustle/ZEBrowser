/**
 * Unread counts from page titles. Many sites show new notifications or messages as a number
 * in the title, e.g. "(3) Messages" or "[12] Inbox". This works for any website without
 * site-specific code; sites that do not do this simply show no count.
 */
const PATTERNS = [/^\s*\((\d{1,5})\+?\)/u, /^\s*\[(\d{1,5})\+?\]/u]

export function unreadFromTitle(title: string): number {
  for (const pattern of PATTERNS) {
    const match = pattern.exec(title)
    if (match) return Number(match[1])
  }
  return 0
}
