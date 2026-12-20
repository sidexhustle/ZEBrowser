import type { WebContents } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import type { AppState } from '@core/ipc/contract'
import { StatePublisher, type StateParts } from '@infra/ipc/state-publisher'

/** The parts of a window's interface the publisher uses. */
function fakeWindow() {
  const sent: unknown[] = []
  const contents = {
    send: (_channel: string, state: unknown) => sent.push(state),
    isDestroyed: () => false,
    isLoading: () => false,
    on: () => contents,
    once: () => contents,
  }
  return { contents: contents as unknown as WebContents, sent }
}

describe('state publisher', () => {
  it('sends the bookmarks to a window only when they changed since it last got them, independently of the configuration', () => {
    vi.useFakeTimers()
    try {
      let config = 1
      let bookmarks = 1
      const parts: StateParts[] = []
      const publisher = new StatePublisher(
        (include) => {
          parts.push(include)
          return {} as Omit<AppState, 'revision'>
        },
        () => config,
        () => bookmarks,
      )
      const window = fakeWindow()
      publisher.addTarget(window.contents)
      const push = () => {
        publisher.schedule()
        vi.runOnlyPendingTimers()
      }
      push()
      push()
      bookmarks += 1
      push()
      config += 1
      push()
      publisher.full(window.contents)
      push()
      expect(parts).toEqual([
        { config: true, bookmarks: true },
        { config: false, bookmarks: false },
        { config: false, bookmarks: true },
        { config: true, bookmarks: false },
        { config: true, bookmarks: true },
        { config: false, bookmarks: false },
      ])
      expect(window.sent).toHaveLength(5)
    } finally {
      vi.useRealTimers()
    }
  })
})
