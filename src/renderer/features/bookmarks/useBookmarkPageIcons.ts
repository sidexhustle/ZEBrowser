import { useEffect, useRef } from 'react'
import { bookmarkUrl } from '@core/domain/bookmarks'
import { bridge } from '@/platform/bridge'
import { useBrowserState } from '@/platform/browser-state'
import { useWorkspace } from '@/state/workspace-store'
import { smallIcon } from './bookmark-actions'

/**
 * Gives bookmarks without an icon the website icon of their page once a tab of any account has
 * loaded exactly that address (main window; the state contains the tabs of all windows).
 */
export function useBookmarkPageIcons(): void {
  const sessions = useWorkspace((state) => state.sessions)
  const bookmarks = useBrowserState((state) => state.bookmarks)
  /** Address and icon pairs already sent. */
  const sent = useRef(new Set<string>())

  useEffect(() => {
    if (!bridge) return
    const missing = new Set(bookmarks.flatMap((node) => (node.kind === 'link' && !node.icon && node.url ? [node.url] : [])))
    if (missing.size === 0) return
    for (const session of Object.values(sessions)) {
      for (const tab of session.tabs) {
        if (tab.state !== 'ready' || !tab.favicon) continue
        const url = bookmarkUrl(tab.url)
        const key = `${url}\u0000${tab.favicon}`
        if (!url || !missing.has(url) || sent.current.has(key)) continue
        sent.current.add(key)
        void smallIcon(tab.favicon).then(async (icon) => {
          if (icon) await bridge?.invoke('bookmarks:pageIcon', { url, icon }).catch(() => undefined)
        })
      }
    }
  }, [sessions, bookmarks])
}
