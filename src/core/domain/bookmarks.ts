import { normalizeUrl } from './navigation'
import { shortenText } from './text'

/**
 * Bookmarks and folders shared by all accounts (they belong to no account's session). The list is
 * flat: `parentId` names the folder (null: directly on the bookmarks bar), and the order of the
 * list within one folder is the display order.
 */
export type BookmarkKind = 'link' | 'folder'

export interface BookmarkNode {
  id: string
  parentId: string | null
  kind: BookmarkKind
  title: string
  /** Links only: a web address the app can open. */
  url?: string
  /** Links only: a small PNG image as a data: URL (see `bookmarkIcon`). */
  icon?: string
  /** When it was added (milliseconds since 1970). */
  addedAt: number
  /**
   * The account group whose bookmarks bars show it — only for items directly on the bar; items in
   * a folder follow their folder. Without a group an item appears only in Settings › Bookmarks.
   */
  groupId?: string
}

export const BOOKMARK_LIMITS = {
  /** Bookmarks and folders together. */
  nodes: 10_000,
  /** Levels of folders, counting the bookmarks bar as level 0. */
  depth: 32,
  titleLength: 300,
  urlLength: 2048,
  /** Length of one icon's data: URL. */
  iconChars: 4096,
  /** Width and height of an icon's image. */
  iconPixels: 64,
  /** All icons together: the bookmarks are sent to every window when they change. */
  iconTotalChars: 2 * 1024 * 1024,
  /** Bookmark files that are imported. */
  fileBytes: 50 * 1024 * 1024,
} as const

export const BOOKMARKS_BAR_TITLE = 'Bookmarks bar'

/** A change to the bookmarks could not be made; the message is shown to the user. */
export class BookmarkError extends Error {
  override readonly name = 'BookmarkError'
}

/** A name on one line (line breaks and control characters become spaces), at most 300 characters. */
export function bookmarkTitle(raw: string): string {
  return shortenText(raw.replace(/[\p{Cc}\s]+/gu, ' ').trim(), BOOKMARK_LIMITS.titleLength).trim()
}

/**
 * A bookmark's address, or null: an http(s) address the app can open (see `normalizeUrl`), without
 * a user name or password, at most 2,048 characters. Typed addresses may leave out "https://";
 * addresses from files must be complete.
 */
export function bookmarkUrl(raw: string, options: { typed?: boolean } = {}): string | null {
  const text = raw.trim()
  if (text.length > 2 * BOOKMARK_LIMITS.urlLength) return null
  if (!options.typed && !/^https?:\/\//iu.test(text)) return null
  const url = normalizeUrl(text)
  if (!url || url.length > BOOKMARK_LIMITS.urlLength) return null
  const parsed = new URL(url)
  return parsed.username || parsed.password ? null : url
}

/** What a bookmark is called on the bar and in menus: its name, or its address when it has none. */
export function bookmarkLabel(node: Pick<BookmarkNode, 'title' | 'url' | 'kind'>): string {
  return node.title || (node.kind === 'link' ? (node.url ?? '') : 'Unnamed folder')
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const PNG_DATA_URL = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/u
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const IHDR = [0x49, 0x48, 0x44, 0x52]

/** The first `count` bytes of base64 text. */
function leadingBytes(base64: string, count: number): number[] {
  const bytes: number[] = []
  let buffer = 0
  let bits = 0
  for (const char of base64) {
    const value = BASE64.indexOf(char)
    if (value < 0 || bytes.length === count) break
    buffer = ((buffer << 6) | value) & 0xffffff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
    }
  }
  return bytes
}

/** Width and height from a PNG's header, or null when it is not a PNG image. */
export function pngSize(base64: string): { width: number; height: number } | null {
  const bytes = leadingBytes(base64, 24)
  if (
    bytes.length < 24 ||
    PNG_SIGNATURE.some((byte, index) => bytes[index] !== byte) ||
    IHDR.some((byte, index) => bytes[12 + index] !== byte)
  ) {
    return null
  }
  const read = (offset: number) => ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0
  return { width: read(16), height: read(20) }
}

/**
 * A bookmark's icon, or undefined: a PNG data: URL of at most 4 KB whose image is at most 64×64
 * pixels — read from the PNG header, so a tiny file cannot declare a huge image.
 */
export function bookmarkIcon(raw: string | undefined): string | undefined {
  if (!raw || raw.length > BOOKMARK_LIMITS.iconChars) return undefined
  const match = PNG_DATA_URL.exec(raw)
  const size = match ? pngSize(match[1]) : null
  const max = BOOKMARK_LIMITS.iconPixels
  return size && size.width > 0 && size.height > 0 && size.width <= max && size.height <= max ? raw : undefined
}

/** Characters used by all icons together (see `BOOKMARK_LIMITS.iconTotalChars`). */
export function iconChars(nodes: readonly BookmarkNode[]): number {
  return nodes.reduce((sum, node) => sum + (node.icon?.length ?? 0), 0)
}

function childMap(nodes: readonly BookmarkNode[]): Map<string | null, BookmarkNode[]> {
  const map = new Map<string | null, BookmarkNode[]>()
  for (const node of nodes) {
    const list = map.get(node.parentId)
    if (list) list.push(node)
    else map.set(node.parentId, [node])
  }
  return map
}

/** The items of a folder (null: the bookmarks bar) in display order. */
export function childrenOf(nodes: readonly BookmarkNode[], parentId: string | null): BookmarkNode[] {
  return nodes.filter((node) => node.parentId === parentId)
}

/** The node and everything inside it. */
export function subtreeIds(nodes: readonly BookmarkNode[], id: string): Set<string> {
  const children = childMap(nodes)
  const ids = new Set([id])
  const stack = [id]
  while (stack.length > 0) {
    for (const child of children.get(stack.pop() as string) ?? []) {
      if (ids.has(child.id)) continue
      ids.add(child.id)
      stack.push(child.id)
    }
  }
  return ids
}

/** Folder level of a node: 1 directly on the bookmarks bar, 2 inside a folder on the bar, … */
export function depthOf(nodes: readonly BookmarkNode[], id: string | null): number {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  let depth = 0
  let current = id === null ? undefined : byId.get(id)
  while (current && depth <= nodes.length) {
    depth += 1
    current = current.parentId === null ? undefined : byId.get(current.parentId)
  }
  return depth
}

/** Levels a node takes up: 1 for a bookmark or an empty folder. */
export function heightOf(nodes: readonly BookmarkNode[], id: string): number {
  const children = childMap(nodes)
  const visit = (nodeId: string, level: number): number =>
    Math.max(level, ...(children.get(nodeId) ?? []).map((child) => (level > nodes.length ? level : visit(child.id, level + 1))))
  return visit(id, 1)
}

/** All nodes reachable from the bookmarks bar, each folder directly followed by its contents. */
export function inTreeOrder(nodes: readonly BookmarkNode[]): BookmarkNode[] {
  const children = childMap(nodes)
  const result: BookmarkNode[] = []
  const visit = (parentId: string | null) => {
    for (const child of children.get(parentId) ?? []) {
      result.push(child)
      if (child.kind === 'folder') visit(child.id)
    }
  }
  visit(null)
  return result
}

export interface FolderChoice {
  /** null: the bookmarks bar. */
  id: string | null
  title: string
  /** 0 for the bookmarks bar. */
  depth: number
}

/** The bookmarks bar and every folder in tree order — without `excluding` and what is inside it. */
export function folderChoices(nodes: readonly BookmarkNode[], excluding?: string): FolderChoice[] {
  const skip = excluding ? subtreeIds(nodes, excluding) : new Set<string>()
  return [
    { id: null, title: BOOKMARKS_BAR_TITLE, depth: 0 },
    ...inTreeOrder(nodes)
      .filter((node) => node.kind === 'folder' && !skip.has(node.id))
      .map((node) => ({ id: node.id, title: bookmarkLabel(node), depth: depthOf(nodes, node.id) })),
  ]
}

/** The first bookmark of an address in `groupId` (null: without a group) — the star shows it as bookmarked. */
export function findInGroup(nodes: readonly BookmarkNode[], url: string, groupId: string | null): BookmarkNode | undefined {
  return nodes.find((node) => node.kind === 'link' && node.url === url && groupOf(nodes, node.id) === groupId)
}

/** The first bookmark of an address (the star shows it as bookmarked). */
export function findByUrl(nodes: readonly BookmarkNode[], url: string): BookmarkNode | undefined {
  return nodes.find((node) => node.kind === 'link' && node.url === url)
}

/** Inserts a node into its folder at `index` among the folder's items (clamped; default: the end). */
export function insertNode(nodes: readonly BookmarkNode[], node: BookmarkNode, index?: number): BookmarkNode[] {
  const siblings = childrenOf(nodes, node.parentId)
  const at = Math.max(0, Math.min(index ?? siblings.length, siblings.length))
  if (at === siblings.length) return [...nodes, node]
  const position = nodes.indexOf(siblings[at])
  return [...nodes.slice(0, position), node, ...nodes.slice(position)]
}

/** Checks that a folder can receive an item that takes up `height` levels. */
export function requireFolder(nodes: readonly BookmarkNode[], parentId: string | null, height = 1): void {
  if (parentId !== null && nodes.find((node) => node.id === parentId)?.kind !== 'folder') {
    throw new BookmarkError('This folder no longer exists.')
  }
  if (depthOf(nodes, parentId) + height > BOOKMARK_LIMITS.depth) {
    throw new BookmarkError(`Folders can be nested at most ${BOOKMARK_LIMITS.depth} levels deep.`)
  }
}

/** The group of an item: the group of the item on the bar that contains it (null: no group). */
export function groupOf(nodes: readonly BookmarkNode[], id: string): string | null {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  let current = byId.get(id)
  for (let steps = 0; current && current.parentId !== null && steps <= nodes.length; steps += 1) current = byId.get(current.parentId)
  return current?.groupId ?? null
}

/** The items a bookmarks bar of an account of `groupId` shows directly (folders bring their contents). */
export function barItems(nodes: readonly BookmarkNode[], groupId: string | null): BookmarkNode[] {
  return groupId === null ? [] : nodes.filter((node) => node.parentId === null && node.groupId === groupId)
}

/** Whether a bar of an account of `groupId` shows the item (also inside a folder). */
export function isShownIn(nodes: readonly BookmarkNode[], id: string, groupId: string | null): boolean {
  return groupId !== null && groupOf(nodes, id) === groupId
}

/**
 * Moves items into a folder (null: the bookmarks bar) at `index` — their position among the
 * folder's items once the moved items have been taken out — keeping their order in the tree.
 * Items inside another moved folder go with it. A folder cannot go into itself or one of its
 * subfolders. Items moved onto the bar keep the group they showed in; items moved into a folder
 * follow that folder.
 */
export function moveNodes(nodes: readonly BookmarkNode[], ids: readonly string[], parentId: string | null, index: number): BookmarkNode[] {
  const wanted = new Set(ids)
  for (const id of wanted) if (!nodes.some((node) => node.id === id)) throw new BookmarkError('This bookmark no longer exists.')
  const ordered = inTreeOrder(nodes)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const inMoved = (node: BookmarkNode): boolean => {
    for (let parent = node.parentId; parent !== null; parent = byId.get(parent)?.parentId ?? null) if (wanted.has(parent)) return true
    return false
  }
  const moving = ordered.filter((node) => wanted.has(node.id) && !inMoved(node))
  if (moving.length === 0) return [...nodes]
  if (parentId !== null) {
    if (moving.some((node) => subtreeIds(nodes, node.id).has(parentId))) throw new BookmarkError('A folder cannot be moved into itself.')
  }
  requireFolder(nodes, parentId, Math.max(...moving.map((node) => heightOf(nodes, node.id))))
  const movedIds = new Set(moving.map((node) => node.id))
  let result = nodes.filter((node) => !movedIds.has(node.id))
  const siblings = childrenOf(result, parentId)
  let at = Math.max(0, Math.min(index, siblings.length))
  for (const node of moving) {
    const { groupId: _ownGroup, ...rest } = node
    const group = parentId === null ? groupOf(nodes, node.id) : null
    result = insertNode(result, { ...rest, parentId, ...(group ? { groupId: group } : {}) }, at)
    at += 1
  }
  return result
}

/** Moves a node into a folder (null: the bookmarks bar) at `index` (see `moveNodes`). */
export function moveNode(nodes: readonly BookmarkNode[], id: string, parentId: string | null, index: number): BookmarkNode[] {
  return moveNodes(nodes, [id], parentId, index)
}

/** Removes items and everything inside them. */
export function removeNodes(nodes: readonly BookmarkNode[], ids: readonly string[]): BookmarkNode[] {
  const removed = new Set<string>()
  for (const id of ids) for (const each of subtreeIds(nodes, id)) removed.add(each)
  return nodes.filter((node) => !removed.has(node.id))
}

/** Removes a node and everything inside it. */
export function removeNode(nodes: readonly BookmarkNode[], id: string): BookmarkNode[] {
  const ids = subtreeIds(nodes, id)
  return nodes.filter((node) => !ids.has(node.id))
}
