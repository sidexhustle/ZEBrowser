import {
  BOOKMARK_LIMITS,
  BookmarkError,
  bookmarkIcon,
  depthOf,
  bookmarkTitle,
  bookmarkUrl,
  findByUrl,
  iconChars,
  insertNode,
  inTreeOrder,
  moveNode,
  removeNode,
  requireFolder,
  type BookmarkNode,
} from '@core/domain/bookmarks'
import { asc, eq, inArray } from 'drizzle-orm'
import type { AppDatabase, SqlQuery } from './database'
import { bookmarks } from './schema'

/** Rows per statement: far below SQLite's limit of bound values. */
const CHUNK = 500

/** Position of every node among the items of its folder. */
function positions(nodes: readonly BookmarkNode[]): Map<string, number> {
  const next = new Map<string | null, number>()
  const result = new Map<string, number>()
  for (const node of nodes) {
    const position = next.get(node.parentId) ?? 0
    next.set(node.parentId, position + 1)
    result.set(node.id, position)
  }
  return result
}

function chunks<T>(items: readonly T[]): T[][] {
  const result: T[][] = []
  for (let start = 0; start < items.length; start += CHUNK) result.push(items.slice(start, start + CHUNK))
  return result
}

const tooMany = () => new BookmarkError(`ZE Browser keeps up to ${BOOKMARK_LIMITS.nodes.toLocaleString('en-US')} bookmarks and folders.`)

/**
 * Bookmarks and folders shared by all accounts, kept in memory and written through to SQLite.
 * Every change is written in one transaction; the list in memory changes only after it committed.
 */
export class BookmarkStore {
  private revision = 1
  private readonly listeners = new Set<() => void>()

  private constructor(
    private readonly db: AppDatabase,
    private nodes: BookmarkNode[],
    private readonly newId: () => string,
    private readonly now: () => number,
  ) {}

  static async load(db: AppDatabase, newId: () => string, now: () => number = Date.now): Promise<BookmarkStore> {
    const rows = await db.orm.select().from(bookmarks).orderBy(asc(bookmarks.position), asc(bookmarks.id))
    const nodes: BookmarkNode[] = []
    for (const row of rows) {
      const node: BookmarkNode = {
        id: row.id,
        parentId: row.parentId,
        kind: row.kind === 'folder' ? 'folder' : 'link',
        title: row.title,
        addedAt: row.addedAt,
      }
      if (node.kind === 'link') {
        // Values written by other versions are tolerated: a bookmark without a usable address is not shown.
        const url = row.url ? bookmarkUrl(row.url) : null
        if (!url) continue
        node.url = url
        const icon = bookmarkIcon(row.icon ?? undefined)
        if (icon) node.icon = icon
      }
      nodes.push(node)
    }
    return new BookmarkStore(db, inTreeOrder(nodes), newId, now)
  }

  list(): BookmarkNode[] {
    return [...this.nodes]
  }

  /** Changes with every committed change. */
  getRevision(): number {
    return this.revision
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  get(id: string): BookmarkNode | undefined {
    return this.nodes.find((node) => node.id === id)
  }

  /** A new bookmark in a folder (null: the bookmarks bar), at `index` or at the end. */
  add(input: { parentId: string | null; title: string; url: string; icon?: string; index?: number }): BookmarkNode {
    const url = bookmarkUrl(input.url, { typed: true })
    if (!url) throw new BookmarkError(`“${input.url.trim().slice(0, 200)}” is not a web address.`)
    const node: BookmarkNode = {
      id: this.newId(),
      parentId: input.parentId,
      kind: 'link',
      title: bookmarkTitle(input.title),
      url,
      addedAt: this.now(),
    }
    const icon = bookmarkIcon(input.icon)
    if (icon && iconChars(this.nodes) + icon.length <= BOOKMARK_LIMITS.iconTotalChars) node.icon = icon
    this.insert(node, input.index)
    return node
  }

  /** The bookmark of a page: the existing one for that address, or a new one at the end of the bar. */
  addPage(input: { title: string; url: string; icon?: string }): BookmarkNode {
    const url = bookmarkUrl(input.url)
    const existing = url ? findByUrl(this.nodes, url) : undefined
    return existing ?? this.add({ ...input, parentId: null })
  }

  addFolder(input: { parentId: string | null; title: string; index?: number }): BookmarkNode {
    const node: BookmarkNode = {
      id: this.newId(),
      parentId: input.parentId,
      kind: 'folder',
      title: bookmarkTitle(input.title) || 'New folder',
      addedAt: this.now(),
    }
    this.insert(node, input.index)
    return node
  }

  update(id: string, patch: { title?: string; url?: string }): void {
    const node = this.require(id)
    const next: BookmarkNode = { ...node }
    if (patch.title !== undefined) next.title = bookmarkTitle(patch.title) || (node.kind === 'folder' ? 'New folder' : '')
    if (patch.url !== undefined) {
      if (node.kind !== 'link') throw new BookmarkError('A folder has no address.')
      const url = bookmarkUrl(patch.url, { typed: true })
      if (!url) throw new BookmarkError(`“${patch.url.trim().slice(0, 200)}” is not a web address.`)
      next.url = url
    }
    this.commit(this.nodes.map((item) => (item.id === id ? next : item)))
  }

  /** Moves an item into a folder (null: the bookmarks bar) at `index` among its new neighbours. */
  move(id: string, parentId: string | null, index: number): void {
    this.commit(moveNode(this.nodes, id, parentId, index))
  }

  /** Deletes an item and everything inside it; returns how many bookmarks and folders were deleted. */
  remove(id: string): number {
    this.require(id)
    const next = removeNode(this.nodes, id)
    const removed = this.nodes.length - next.length
    this.commit(next)
    return removed
  }

  /**
   * Adds imported bookmarks and folders (each folder before its contents, parents that already
   * exist or are part of the list). Icons beyond the total size allowed are left out.
   */
  insertAll(added: readonly BookmarkNode[]): void {
    if (this.nodes.length + added.length > BOOKMARK_LIMITS.nodes) throw tooMany()
    const depths = new Map<string, number>()
    const known = new Map(this.nodes.map((node) => [node.id, node]))
    const depthOfParent = (parentId: string | null) => {
      if (parentId === null) return 0
      const cached = depths.get(parentId)
      if (cached !== undefined) return cached
      const depth = depthOf(this.nodes, parentId)
      depths.set(parentId, depth)
      return depth
    }
    for (const node of added) {
      if (known.has(node.id) || (node.parentId !== null && known.get(node.parentId)?.kind !== 'folder')) {
        throw new BookmarkError('The bookmarks could not be added.')
      }
      const depth = depthOfParent(node.parentId) + 1
      if (depth > BOOKMARK_LIMITS.depth) throw new BookmarkError(`Folders can be nested at most ${BOOKMARK_LIMITS.depth} levels deep.`)
      depths.set(node.id, depth)
      known.set(node.id, node)
    }
    let budget = BOOKMARK_LIMITS.iconTotalChars - iconChars(this.nodes)
    const nodes = added.map((node) => {
      const { icon, ...rest } = node
      const kept = bookmarkIcon(icon)
      if (!kept || kept.length > budget) return rest
      budget -= kept.length
      return { ...rest, icon: kept }
    })
    this.commit([...this.nodes, ...nodes])
  }

  private require(id: string): BookmarkNode {
    const node = this.get(id)
    if (!node) throw new BookmarkError('This bookmark no longer exists.')
    return node
  }

  private insert(node: BookmarkNode, index?: number): void {
    if (this.nodes.length >= BOOKMARK_LIMITS.nodes) throw tooMany()
    requireFolder(this.nodes, node.parentId)
    this.commit(insertNode(this.nodes, node, index))
  }

  /** Writes what differs from the list in memory in one transaction, then uses the new list. */
  private commit(next: BookmarkNode[]): void {
    const queries = this.changes(next)
    if (queries.length > 0) this.db.transaction(queries)
    this.nodes = next
    this.revision += 1
    for (const listener of this.listeners) listener()
  }

  private changes(next: readonly BookmarkNode[]): SqlQuery[] {
    const { orm } = this.db
    const before = new Map(this.nodes.map((node) => [node.id, node]))
    const after = new Set(next.map((node) => node.id))
    const oldPositions = positions(this.nodes)
    const newPositions = positions(next)
    const queries: SqlQuery[] = []
    for (const ids of chunks(this.nodes.filter((node) => !after.has(node.id)).map((node) => node.id))) {
      queries.push(orm.delete(bookmarks).where(inArray(bookmarks.id, ids)))
    }
    // Folders before their contents: the contents refer to them.
    const inserted = inTreeOrder(next).filter((node) => !before.has(node.id))
    for (const rows of chunks(inserted)) {
      queries.push(
        orm.insert(bookmarks).values(
          rows.map((node) => ({
            id: node.id,
            parentId: node.parentId,
            position: newPositions.get(node.id) ?? 0,
            kind: node.kind,
            title: node.title,
            url: node.url ?? null,
            icon: node.icon ?? null,
            addedAt: node.addedAt,
          })),
        ),
      )
    }
    for (const node of next) {
      const old = before.get(node.id)
      if (!old) continue
      const position = newPositions.get(node.id) ?? 0
      if (
        old.parentId !== node.parentId ||
        old.title !== node.title ||
        old.url !== node.url ||
        old.icon !== node.icon ||
        oldPositions.get(node.id) !== position
      ) {
        queries.push(
          orm
            .update(bookmarks)
            .set({ parentId: node.parentId, position, title: node.title, url: node.url ?? null, icon: node.icon ?? null })
            .where(eq(bookmarks.id, node.id)),
        )
      }
    }
    return queries
  }
}
