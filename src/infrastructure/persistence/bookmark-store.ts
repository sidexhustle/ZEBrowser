import {
  BOOKMARK_LIMITS,
  BookmarkError,
  bookmarkIcon,
  depthOf,
  bookmarkTitle,
  bookmarkUrl,
  findInGroup,
  iconChars,
  insertNode,
  inTreeOrder,
  moveNodes,
  removeNodes,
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
      if (row.groupId && row.parentId === null) node.groupId = row.groupId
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
  add(input: {
    parentId: string | null
    title: string
    url: string
    icon?: string
    index?: number
    groupId?: string | null
  }): BookmarkNode {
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
    if (input.parentId === null && input.groupId) node.groupId = input.groupId
    const icon = bookmarkIcon(input.icon)
    if (icon && iconChars(this.nodes) + icon.length <= BOOKMARK_LIMITS.iconTotalChars) node.icon = icon
    this.insert(node, input.index)
    return node
  }

  /**
   * The bookmark of a page in a group: the existing one for that address shown in the group, or a
   * new one at the end of the bar in that group.
   */
  addPage(input: { title: string; url: string; icon?: string; groupId: string | null }): BookmarkNode {
    const url = bookmarkUrl(input.url)
    const existing = url ? findInGroup(this.nodes, url, input.groupId) : undefined
    return existing ?? this.add({ ...input, parentId: null })
  }

  addFolder(input: { parentId: string | null; title: string; index?: number; groupId?: string | null }): BookmarkNode {
    const node: BookmarkNode = {
      id: this.newId(),
      parentId: input.parentId,
      kind: 'folder',
      title: bookmarkTitle(input.title) || 'New folder',
      addedAt: this.now(),
    }
    if (input.parentId === null && input.groupId) node.groupId = input.groupId
    this.insert(node, input.index)
    return node
  }

  /** `icon`: a new icon, or null to go back to the automatic icon. */
  update(id: string, patch: { title?: string; url?: string; icon?: string | null }): void {
    const node = this.require(id)
    const next: BookmarkNode = { ...node }
    if (patch.icon !== undefined) {
      if (node.kind !== 'link') throw new BookmarkError('A folder has no icon.')
      delete next.icon
      if (patch.icon !== null) next.icon = this.acceptIcon(patch.icon, node.icon)
    }
    if (patch.title !== undefined) next.title = bookmarkTitle(patch.title) || (node.kind === 'folder' ? 'New folder' : '')
    if (patch.url !== undefined) {
      if (node.kind !== 'link') throw new BookmarkError('A folder has no address.')
      const url = bookmarkUrl(patch.url, { typed: true })
      if (!url) throw new BookmarkError(`“${patch.url.trim().slice(0, 200)}” is not a web address.`)
      next.url = url
    }
    this.commit(this.nodes.map((item) => (item.id === id ? next : item)))
  }

  /**
   * Gives the icon of a page that finished loading to the bookmarks of exactly that address that
   * have none; returns how many got it.
   */
  setPageIcon(url: string, icon: string): number {
    const address = bookmarkUrl(url)
    if (!address) return 0
    const targets = this.nodes.filter((node) => node.kind === 'link' && node.url === address && !node.icon)
    if (targets.length === 0) return 0
    const kept = bookmarkIcon(icon)
    if (!kept || iconChars(this.nodes) + kept.length * targets.length > BOOKMARK_LIMITS.iconTotalChars) return 0
    const ids = new Set(targets.map((node) => node.id))
    this.commit(this.nodes.map((node) => (ids.has(node.id) ? { ...node, icon: kept } : node)))
    return targets.length
  }

  /** Moves an item into a folder (null: the bookmarks bar) at `index` among its new neighbours. */
  move(id: string, parentId: string | null, index: number): void {
    this.moveMany([id], parentId, index)
  }

  /** Moves items together, keeping their order (see `moveNodes`), in one transaction. */
  moveMany(ids: readonly string[], parentId: string | null, index: number): void {
    this.commit(moveNodes(this.nodes, ids, parentId, index))
  }

  /** Deletes an item and everything inside it; returns how many bookmarks and folders were deleted. */
  remove(id: string): number {
    return this.removeMany([id])
  }

  /** Deletes items and everything inside them in one transaction; returns how many were deleted. */
  removeMany(ids: readonly string[]): number {
    for (const id of ids) this.require(id)
    const next = removeNodes(this.nodes, ids)
    const removed = this.nodes.length - next.length
    this.commit(next)
    return removed
  }

  /**
   * Sets the group of items on the bookmarks bar (null: no group). The group must exist and be
   * saved (the database refers to it).
   */
  setGroup(ids: readonly string[], groupId: string | null): void {
    const targets = new Set(ids)
    for (const id of targets) {
      if (this.require(id).parentId !== null) throw new BookmarkError('Only bookmarks and folders on the bookmarks bar have a group.')
    }
    this.commit(
      this.nodes.map((node) => {
        if (!targets.has(node.id)) return node
        const { groupId: _previous, ...rest } = node
        return groupId ? { ...rest, groupId } : rest
      }),
    )
  }

  /** Removes groups that no longer exist (their bookmarks keep existing, without a group). */
  retainGroups(groupIds: ReadonlySet<string>): void {
    if (!this.nodes.some((node) => node.groupId && !groupIds.has(node.groupId))) return
    this.commit(
      this.nodes.map((node) => {
        if (!node.groupId || groupIds.has(node.groupId)) return node
        const { groupId: _gone, ...rest } = node
        return rest
      }),
    )
  }

  /**
   * Adds imported bookmarks and folders (each folder before its contents, parents that already
   * exist or are part of the list). Icons beyond the total size allowed are left out.
   */
  insertAll(added: readonly BookmarkNode[]): { iconsLeftOut: number } {
    const { nodes, iconsLeftOut } = this.prepare(added)
    this.commit([...this.nodes, ...nodes])
    return { iconsLeftOut }
  }

  /** Throws the BookmarkError `insertAll` would throw for these items, without changing anything. */
  checkInsert(added: readonly BookmarkNode[]): void {
    this.prepare(added)
  }

  private prepare(added: readonly BookmarkNode[]): { nodes: BookmarkNode[]; iconsLeftOut: number } {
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
    let iconsLeftOut = 0
    const nodes = added.map((node) => {
      const { icon, ...rest } = node
      const kept = bookmarkIcon(icon)
      if (!kept || kept.length > budget) {
        if (icon) iconsLeftOut += 1
        return rest
      }
      budget -= kept.length
      return { ...rest, icon: kept }
    })
    return { nodes, iconsLeftOut }
  }

  /** A valid icon that fits into the total size allowed for icons (replacing `previous`). */
  private acceptIcon(icon: string, previous?: string): string {
    const kept = bookmarkIcon(icon)
    if (!kept) throw new BookmarkError('This image cannot be used as a bookmark icon.')
    if (iconChars(this.nodes) - (previous?.length ?? 0) + kept.length > BOOKMARK_LIMITS.iconTotalChars) {
      throw new BookmarkError('The bookmarks have too many icons already. Remove some icons first.')
    }
    return kept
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
            groupId: node.groupId ?? null,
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
        old.groupId !== node.groupId ||
        oldPositions.get(node.id) !== position
      ) {
        queries.push(
          orm
            .update(bookmarks)
            .set({
              parentId: node.parentId,
              position,
              title: node.title,
              url: node.url ?? null,
              icon: node.icon ?? null,
              groupId: node.groupId ?? null,
            })
            .where(eq(bookmarks.id, node.id)),
        )
      }
    }
    return queries
  }
}
