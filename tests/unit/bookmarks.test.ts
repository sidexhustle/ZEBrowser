import { describe, expect, it } from 'vitest'
import {
  BOOKMARK_LIMITS,
  BookmarkError,
  bookmarkIcon,
  bookmarkLabel,
  bookmarkTitle,
  bookmarkUrl,
  childrenOf,
  depthOf,
  findByUrl,
  folderChoices,
  heightOf,
  iconChars,
  insertNode,
  inTreeOrder,
  barItems,
  findInGroup,
  groupOf,
  isShownIn,
  moveNode,
  moveNodes,
  removeNode,
  removeNodes,
  subtreeIds,
  type BookmarkNode,
} from '@core/domain/bookmarks'

/** A real 16×16 PNG. */
const ICON =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR42mOQq7jznxLMMGrAqAGjBgwXAwBS3HEfXnXoBQAAAABJRU5ErkJggg=='

/** Only a PNG header that declares the given size (enough for the size check). */
function pngHeader(width: number, height: number): string {
  const bytes = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(bytes)
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return `data:image/png;base64,${bytes.toString('base64')}`
}

const link = (id: string, parentId: string | null, url = `https://example.com/${id}`): BookmarkNode => ({
  id,
  parentId,
  kind: 'link',
  title: id,
  url,
  addedAt: 1,
})
const folder = (id: string, parentId: string | null): BookmarkNode => ({ id, parentId, kind: 'folder', title: id, addedAt: 1 })

// Bar: a, F1 [ b, F2 [ c ] ], d
const tree: BookmarkNode[] = [link('a', null), folder('F1', null), link('b', 'F1'), folder('F2', 'F1'), link('c', 'F2'), link('d', null)]
const ids = (nodes: readonly BookmarkNode[]) => nodes.map((node) => node.id)

describe('bookmark names and addresses', () => {
  it('keeps names on one line and at most 300 characters', () => {
    expect(bookmarkTitle('  News\n\tof today  ')).toBe('News of today')
    expect(bookmarkTitle('x'.repeat(400))).toHaveLength(BOOKMARK_LIMITS.titleLength)
    expect(bookmarkLabel({ kind: 'link', title: '', url: 'https://example.com/' })).toBe('https://example.com/')
    expect(bookmarkLabel({ kind: 'folder', title: '' })).toBe('Unnamed folder')
  })

  it('accepts only web addresses the app can open', () => {
    expect(bookmarkUrl('https://example.com/a?b=1&c=2')).toBe('https://example.com/a?b=1&c=2')
    expect(bookmarkUrl('example.com/news', { typed: true })).toBe('https://example.com/news')
    // Addresses from files must be complete.
    expect(bookmarkUrl('example.com/news')).toBeNull()
    for (const address of [
      'javascript:alert(1)',
      'file:///C:/Windows/win.ini',
      'chrome://settings',
      'ftp://example.com/',
      'https://user:secret@example.com/',
      'http://intranet/',
      `https://example.com/${'p'.repeat(BOOKMARK_LIMITS.urlLength)}`,
      'https://exa mple.com/',
    ]) {
      expect(bookmarkUrl(address, { typed: true })).toBeNull()
    }
  })
})

describe('bookmark icons', () => {
  it('keeps small PNG images only', () => {
    expect(bookmarkIcon(ICON)).toBe(ICON)
    expect(bookmarkIcon(pngHeader(64, 64))).toBe(pngHeader(64, 64))
    // A tiny file may declare a huge image: refused before any picture is made from it.
    expect(bookmarkIcon(pngHeader(5000, 5000))).toBeUndefined()
    expect(bookmarkIcon(pngHeader(0, 16))).toBeUndefined()
    expect(bookmarkIcon(`data:image/png;base64,${'A'.repeat(BOOKMARK_LIMITS.iconChars)}`)).toBeUndefined()
    expect(bookmarkIcon('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBeUndefined()
    expect(bookmarkIcon('data:image/png;base64,not base64!')).toBeUndefined()
    expect(bookmarkIcon('https://example.com/favicon.png')).toBeUndefined()
    expect(iconChars([{ ...link('a', null), icon: ICON }, link('b', null)])).toBe(ICON.length)
  })
})

describe('bookmark tree', () => {
  it('lists folders in order and measures depth and height', () => {
    expect(ids(childrenOf(tree, null))).toEqual(['a', 'F1', 'd'])
    expect(ids(inTreeOrder(tree))).toEqual(['a', 'F1', 'b', 'F2', 'c', 'd'])
    expect([...subtreeIds(tree, 'F1')]).toEqual(expect.arrayContaining(['F1', 'b', 'F2', 'c']))
    expect(subtreeIds(tree, 'F1').size).toBe(4)
    expect([depthOf(tree, 'a'), depthOf(tree, 'c'), depthOf(tree, null)]).toEqual([1, 3, 0])
    expect([heightOf(tree, 'F1'), heightOf(tree, 'a')]).toEqual([3, 1])
    expect(folderChoices(tree).map((choice) => [choice.id, choice.depth])).toEqual([
      [null, 0],
      ['F1', 1],
      ['F2', 2],
    ])
    // A folder cannot be chosen as the new place of itself or of one of its subfolders.
    expect(folderChoices(tree, 'F1').map((choice) => choice.id)).toEqual([null])
    expect(findByUrl(tree, 'https://example.com/c')?.id).toBe('c')
  })

  it('inserts at a position and moves to the final position among the new neighbours', () => {
    expect(ids(childrenOf(insertNode(tree, link('e', null), 1), null))).toEqual(['a', 'e', 'F1', 'd'])
    expect(ids(childrenOf(insertNode(tree, link('e', null), 99), null))).toEqual(['a', 'F1', 'd', 'e'])
    // Index = position after taking the item out: "a" to position 1 → F1, a, d.
    expect(ids(childrenOf(moveNode(tree, 'a', null, 1), null))).toEqual(['F1', 'a', 'd'])
    const moved = moveNode(tree, 'd', 'F2', 0)
    expect(ids(childrenOf(moved, 'F2'))).toEqual(['d', 'c'])
    expect(ids(childrenOf(moved, null))).toEqual(['a', 'F1'])
    // Moving a folder keeps everything inside it.
    expect(ids(childrenOf(moveNode(tree, 'F2', null, 0), 'F2'))).toEqual(['c'])
  })

  it('refuses moves into itself, into a bookmark, into a missing folder or too deep', () => {
    expect(() => moveNode(tree, 'F1', 'F2', 0)).toThrow(BookmarkError)
    expect(() => moveNode(tree, 'F1', 'F1', 0)).toThrow('A folder cannot be moved into itself.')
    expect(() => moveNode(tree, 'a', 'd', 0)).toThrow('This folder no longer exists.')
    expect(() => moveNode(tree, 'a', 'gone', 0)).toThrow(BookmarkError)
    expect(() => moveNode(tree, 'gone', null, 0)).toThrow('This bookmark no longer exists.')
    const chain: BookmarkNode[] = [folder('L1', null)]
    for (let level = 2; level <= BOOKMARK_LIMITS.depth; level += 1) chain.push(folder(`L${level}`, `L${level - 1}`))
    expect(depthOf(chain, `L${BOOKMARK_LIMITS.depth}`)).toBe(BOOKMARK_LIMITS.depth)
    expect(() => moveNode([...chain, link('x', null)], 'x', `L${BOOKMARK_LIMITS.depth}`, 0)).toThrow(/at most 32 levels/u)
    expect(() => moveNode([...chain, folder('G', null), folder('H', 'G')], 'G', `L${BOOKMARK_LIMITS.depth - 1}`, 0)).toThrow(BookmarkError)
  })

  it('removes a folder with everything inside it', () => {
    expect(ids(removeNode(tree, 'F1'))).toEqual(['a', 'd'])
    expect(ids(removeNode(tree, 'c'))).toEqual(['a', 'F1', 'b', 'F2', 'd'])
  })
})

describe('bookmarks of account groups', () => {
  // Bar: a (g1), F1 (g2) [ b, F2 [ c ] ], d (no group)
  const grouped: BookmarkNode[] = [
    { ...link('a', null), groupId: 'g1' },
    { ...folder('F1', null), groupId: 'g2' },
    link('b', 'F1', 'https://example.com/a'),
    folder('F2', 'F1'),
    link('c', 'F2'),
    link('d', null),
  ]

  it('shows on a bar only the items of its group; contents follow their folder; no group shows nowhere', () => {
    expect(ids(barItems(grouped, 'g1'))).toEqual(['a'])
    expect(ids(barItems(grouped, 'g2'))).toEqual(['F1'])
    expect(barItems(grouped, null)).toEqual([])
    expect([groupOf(grouped, 'c'), groupOf(grouped, 'd')]).toEqual(['g2', null])
    expect([isShownIn(grouped, 'c', 'g2'), isShownIn(grouped, 'c', 'g1'), isShownIn(grouped, 'd', null)]).toEqual([true, false, false])
    // The same address can be bookmarked in two groups: the star looks only at its own group.
    expect(findInGroup(grouped, 'https://example.com/a', 'g1')?.id).toBe('a')
    expect(findInGroup(grouped, 'https://example.com/a', 'g2')?.id).toBe('b')
    expect(findInGroup(grouped, 'https://example.com/d', 'g1')).toBeUndefined()
  })

  it('moves several items in tree order; items inside a moved folder go with it; onto the bar they keep their group', () => {
    // c (in F2, group g2) and a (g1) and F2 itself: F2 brings c; order by tree: a, F2.
    const moved = moveNodes(grouped, ['c', 'a', 'F2'], null, 0)
    expect(ids(childrenOf(moved, null))).toEqual(['a', 'F2', 'F1', 'd'])
    expect(moved.find((node) => node.id === 'F2')?.groupId).toBe('g2')
    expect(moved.find((node) => node.id === 'a')?.groupId).toBe('g1')
    expect(ids(childrenOf(moved, 'F2'))).toEqual(['c'])
    // Into a folder: they follow the folder (no own group any more).
    const inFolder = moveNodes(grouped, ['a', 'd'], 'F1', 0)
    expect(ids(childrenOf(inFolder, 'F1'))).toEqual(['a', 'd', 'b', 'F2'])
    expect(inFolder.find((node) => node.id === 'a')?.groupId).toBeUndefined()
    expect(groupOf(inFolder, 'a')).toBe('g2')
    // Index among the neighbours without the moved items: d after b in F1.
    expect(ids(childrenOf(moveNodes(grouped, ['d'], 'F1', 1), 'F1'))).toEqual(['b', 'd', 'F2'])
  })

  it('refuses moving a folder into itself and deletes several items with their contents', () => {
    expect(() => moveNodes(grouped, ['a', 'F1'], 'F2', 0)).toThrow('A folder cannot be moved into itself.')
    expect(() => moveNodes(grouped, ['gone'], null, 0)).toThrow(BookmarkError)
    expect(ids(removeNodes(grouped, ['F1', 'c', 'a']))).toEqual(['d'])
  })
})
