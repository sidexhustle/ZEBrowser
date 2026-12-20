import { SIDEBAR_WIDTH } from '@core/domain/types'
import { BookmarksBar } from '@/features/bookmarks/BookmarksBar'
import { FindBar } from '@/features/browser/FindBar'
import { PromptBar } from '@/features/browser/PromptBar'
import { TabStrip, Toolbar } from '@/features/browser/TopArea'
import { NoticeBar } from '@/features/feedback/Toaster'
import { ResizeHandle } from '@/features/sidebar/ResizeHandle'
import { Sidebar } from '@/features/sidebar/Sidebar'
import { useSidebarResize } from '@/features/sidebar/useSidebarResize'
import { WebContent } from '@/features/web-content/WebContent'
import { isDesktop } from '@/platform/bridge'

/** Below this width the sidebar becomes an avatar-only rail. */
const RAIL_THRESHOLD = 150
const SIZING = { width: SIDEBAR_WIDTH.default, min: SIDEBAR_WIDTH.min, max: SIDEBAR_WIDTH.max }

/**
 * Where the Windows caption buttons go: drawn by Windows in the desktop app; drawn as
 * placeholders in the mock UI unless ?frame=0 (the Edge app window already shows real ones).
 */
const captionArea = isDesktop ? 'native' : new URLSearchParams(window.location.search).get('frame') === '0' ? 'none' : 'placeholder'

/** Main window — layout "Workbench": sidebar, tab strip, toolbar, bookmarks bar, page. */
export function AppShell() {
  const { width, handleProps } = useSidebarResize(SIZING)
  return (
    <div className="grid h-full" style={{ gridTemplateColumns: `${width}px minmax(0, 1fr)` }}>
      <Sidebar compact={width < RAIL_THRESHOLD} resizeHandle={<ResizeHandle {...handleProps} />} />
      <div className="flex min-h-0 min-w-0 flex-col">
        <TabStrip captionArea={captionArea} />
        <Toolbar />
        {isDesktop && (
          <>
            <BookmarksBar />
            <FindBar />
            <PromptBar />
            <NoticeBar />
          </>
        )}
        <main className="min-h-0 flex-1 bg-canvas">
          <WebContent />
        </main>
      </div>
    </div>
  )
}
