import type { WebContents } from 'electron'
import { IPC_CHANNELS } from '@core/ipc/channels'
import type { AppState } from '@core/ipc/contract'

/** What a state includes besides the frequently changing parts. */
export interface StateParts {
  config: boolean
  bookmarks: boolean
}

/** Builds the state for one window's interface (each window gets the find, zoom and scope of its own page). */
export type StateBuilder = (include: StateParts, target: WebContents) => Omit<AppState, 'revision'>

interface Target {
  /** Revisions this interface was last sent (-1: it has none, e.g. after a reload). */
  sentConfigRevision: number
  sentBookmarksRevision: number
}

/**
 * Pushes the app state to the interfaces of the open windows, coalescing bursts of changes (page
 * loads produce many) into at most one message per interval. Groups, accounts and settings (which
 * include avatar images) and the bookmarks are only sent to an interface when they changed since it
 * last got them.
 */
export class StatePublisher {
  private timer: NodeJS.Timeout | null = null
  private revision = 0
  private readonly targets = new Map<WebContents, Target>()

  constructor(
    private readonly build: StateBuilder,
    private readonly getConfigRevision: () => number,
    private readonly getBookmarksRevision: () => number,
    private readonly intervalMs = 40,
  ) {}

  /** Starts sending the state to a window's interface (until it is destroyed). */
  addTarget(contents: WebContents): void {
    if (this.targets.has(contents)) return
    const target: Target = { sentConfigRevision: -1, sentBookmarksRevision: -1 }
    this.targets.set(contents, target)
    // A reloaded interface has lost everything: the next state carries the configuration again.
    contents.on('did-start-loading', () => {
      target.sentConfigRevision = -1
      target.sentBookmarksRevision = -1
    })
    contents.once('destroyed', () => this.targets.delete(contents))
  }

  schedule(): void {
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.send()
    }, this.intervalMs)
  }

  /** Complete state for an interface that (re)loads. */
  full(contents: WebContents): AppState {
    this.revision += 1
    const target = this.targets.get(contents)
    if (target) {
      target.sentConfigRevision = this.getConfigRevision()
      target.sentBookmarksRevision = this.getBookmarksRevision()
    }
    return { revision: this.revision, ...this.build({ config: true, bookmarks: true }, contents) }
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private send(): void {
    const configRevision = this.getConfigRevision()
    const bookmarksRevision = this.getBookmarksRevision()
    for (const [contents, target] of this.targets) {
      // A loading interface asks for the full state once it has loaded.
      if (contents.isDestroyed() || contents.isLoading()) continue
      const include = {
        config: configRevision !== target.sentConfigRevision,
        bookmarks: bookmarksRevision !== target.sentBookmarksRevision,
      }
      this.revision += 1
      contents.send(IPC_CHANNELS.state, { revision: this.revision, ...this.build(include, contents) })
      target.sentConfigRevision = configRevision
      target.sentBookmarksRevision = bookmarksRevision
    }
  }
}
