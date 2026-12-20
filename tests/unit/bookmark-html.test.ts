import { describe, expect, it } from 'vitest'
import { placeImport, readBookmarksFile, uniqueFolderName, writeBookmarksFile, type FileItem } from '@core/domain/bookmark-html'
import { BOOKMARK_LIMITS, childrenOf, type BookmarkNode } from '@core/domain/bookmarks'

const ICON =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR42mOQq7jznxLMMGrAqAGjBgwXAwBS3HEfXnXoBQAAAABJRU5ErkJggg=='
const T = 1_797_600_000_000

const node = (id: string, parentId: string | null, extra: Partial<BookmarkNode> = {}): BookmarkNode => ({
  id,
  parentId,
  kind: 'link',
  title: id,
  url: `https://example.com/${id}`,
  addedAt: T,
  ...extra,
})

/** A synthetic export in Chrome's layout (Other bookmarks follow at the top level). */
const CHROME = [
  '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
  '<!-- This is an automatically generated file.',
  '     It will be read and overwritten.',
  '     DO NOT EDIT! -->',
  '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
  '<TITLE>Bookmarks</TITLE>',
  '<H1>Bookmarks</H1>',
  '<DL><p>',
  '    <DT><H3 ADD_DATE="1797600000" LAST_MODIFIED="1797600000" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>',
  '    <DL><p>',
  `        <DT><A HREF="https://docs.example/?a=1&b=2" ADD_DATE="1797600000" ICON="${ICON}">Docs &amp; notes</A>`,
  '        <DT><H3 ADD_DATE="1797600001" LAST_MODIFIED="1797600001">News</H3>',
  '        <DL><p>',
  '            <DT><H3 ADD_DATE="1797600002" LAST_MODIFIED="1797600002">Daily</H3>',
  '            <DL><p>',
  '                <DT><A HREF="https://news.example/today" ADD_DATE="1797600002">Morning &#39;paper&#39;</A>',
  '            </DL><p>',
  '            <DT><H3 ADD_DATE="1797600003" LAST_MODIFIED="1797600003">Empty</H3>',
  '            <DL><p>',
  '            </DL><p>',
  '        </DL><p>',
  '    </DL><p>',
  '    <DT><A HREF="https://other.example/" ADD_DATE="1797600004">Other bookmark</A>',
  '</DL><p>',
  '',
].join('\r\n')

/** The tree of read items as [title, url or children]. */
function outline(items: readonly FileItem[]): unknown[] {
  return items.map((item) => (item.kind === 'folder' ? [item.title, outline(item.children)] : [item.title, item.url]))
}

/** Nodes as nested [title, url or children] starting at a folder. */
function tree(nodes: readonly BookmarkNode[], parentId: string | null = null): unknown[] {
  return childrenOf(nodes, parentId).map((item) => (item.kind === 'folder' ? [item.title, tree(nodes, item.id)] : [item.title, item.url]))
}

function ids() {
  let next = 0
  return () => `new-${++next}`
}

describe('bookmarks file export', () => {
  it('writes a file exactly like Chrome’s export, everything inside the bookmarks-bar folder', () => {
    const nodes = [
      node('a', null, { title: 'Docs & <notes> "quoted" it\'s', url: 'https://docs.example/?a=1&b=2', icon: ICON }),
      node('f', null, { kind: 'folder', title: 'News', url: undefined, addedAt: T + 1000 }),
      node('b', 'f', { title: 'Paper' }),
      node('e', null, { kind: 'folder', title: 'Empty', url: undefined }),
    ]
    expect(writeBookmarksFile(nodes, T)).toBe(
      [
        '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
        '<!-- This is an automatically generated file.',
        '     It will be read and overwritten.',
        '     DO NOT EDIT! -->',
        '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
        '<TITLE>Bookmarks</TITLE>',
        '<H1>Bookmarks</H1>',
        '<DL><p>',
        '    <DT><H3 ADD_DATE="1797600000" LAST_MODIFIED="1797600000" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>',
        '    <DL><p>',
        `        <DT><A HREF="https://docs.example/?a=1&amp;b=2" ADD_DATE="1797600000" ICON="${ICON}">Docs &amp; &lt;notes&gt; &quot;quoted&quot; it&#39;s</A>`,
        '        <DT><H3 ADD_DATE="1797600001" LAST_MODIFIED="1797600001">News</H3>',
        '        <DL><p>',
        '            <DT><A HREF="https://example.com/b" ADD_DATE="1797600000">Paper</A>',
        '        </DL><p>',
        '        <DT><H3 ADD_DATE="1797600000" LAST_MODIFIED="1797600000">Empty</H3>',
        '        <DL><p>',
        '        </DL><p>',
        '    </DL><p>',
        '</DL><p>',
        '',
      ].join('\r\n'),
    )
  })

  it('reads its own export back unchanged', () => {
    const nodes = [
      node('a', null, { title: 'A & B', url: 'https://docs.example/?a=1&b=2&lt=3', icon: ICON }),
      node('f', null, { kind: 'folder', title: 'Folder "1"', url: undefined }),
      node('g', 'f', { kind: 'folder', title: '', url: undefined }),
      node('b', 'g', { title: '' }),
    ]
    const read = readBookmarksFile(writeBookmarksFile(nodes, T))
    expect(read.ok).toBe(true)
    if (!read.ok) return
    const placed = placeImport([], read.items, ids(), T)
    expect(tree(placed.nodes)).toEqual(tree(nodes))
    expect(placed.nodes.find((item) => item.url === 'https://docs.example/?a=1&b=2&lt=3')).toMatchObject({ icon: ICON, addedAt: T })
    expect(placed).toMatchObject({ onBar: true, folder: null, bookmarks: 2, folders: 2 })
  })
})

describe('bookmarks file import', () => {
  it('reads a Chrome export: bookmarks bar, nested and empty folders, other bookmarks, entities, icons and dates', () => {
    const read = readBookmarksFile(CHROME)
    expect(read).toMatchObject({ ok: true, skipped: 0 })
    if (!read.ok) return
    expect(outline(read.items)).toEqual([
      [
        'Bookmarks bar',
        [
          ['Docs & notes', 'https://docs.example/?a=1&b=2'],
          [
            'News',
            [
              ['Daily', [["Morning 'paper'", 'https://news.example/today']]],
              ['Empty', []],
            ],
          ],
        ],
      ],
      ['Other bookmark', 'https://other.example/'],
    ])
    expect(read.items[0]).toMatchObject({ kind: 'folder', toolbar: true, addedAt: 1_797_600_000_000 })
    const docs = (read.items[0] as { children: FileItem[] }).children[0]
    expect(docs).toMatchObject({ icon: ICON, addedAt: 1_797_600_000_000 })
  })

  it('reads Edge and Firefox exports and other browsers’ variations', () => {
    const edge = CHROME.replace('>Bookmarks bar</H3>', '>Favorites bar</H3>')
    const read = readBookmarksFile(edge)
    expect(read.ok && read.items[0]).toMatchObject({ title: 'Favorites bar', toolbar: true })
    const firefox = [
      '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
      '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">',
      '<title>Bookmarks</title>',
      '<h1>Bookmarks Menu</h1>',
      '<dl><p>',
      '    <dt><h3 add_date="1797600000" personal_toolbar_folder="true">Bookmarks Toolbar</h3>',
      '    <dd>Add bookmarks to this folder to see them displayed on the Bookmarks Toolbar',
      '    <dl><p>',
      '        <dt><a href=\'https://forum.example/t/1\' icon_uri="https://forum.example/favicon.ico" SHORTCUTURL="f" LAST_CHARSET="UTF-8">Forum &#x2013; topic</a>',
      '        <dd>A description',
      '        <hr>',
      '        <dt><h3>No list follows</h3>',
      '        <dt><a href="https://news.example/">News</a>',
      '    </dl><p>',
      '</dl>',
    ].join('\n')
    const fx = readBookmarksFile(firefox)
    expect(fx.ok && outline(fx.items)).toEqual([
      [
        'Bookmarks Toolbar',
        [
          ['Forum – topic', 'https://forum.example/t/1'],
          ['No list follows', []],
          ['News', 'https://news.example/'],
        ],
      ],
    ])
    expect(fx.ok && fx.items[0]).toMatchObject({ toolbar: true })
  })

  it('skips entries that are not web addresses the app can open and keeps the rest', () => {
    const file = CHROME.replace(
      '    <DT><A HREF="https://other.example/"',
      [
        '    <DT><A HREF="javascript:alert(document.cookie)">Bookmarklet</A>',
        '    <DT><A HREF="file:///C:/Windows/win.ini">File</A>',
        '    <DT><A HREF="place:sort=8">Firefox query</A>',
        '    <DT><A HREF="chrome://settings">Settings</A>',
        '    <DT><A HREF="https://user:secret@example.com/">Credentials</A>',
        '    <DT><A>No address</A>',
        '    <DT><A HREF="https://other.example/"',
      ].join('\r\n'),
    )
    const read = readBookmarksFile(file)
    expect(read).toMatchObject({ ok: true, skipped: 6 })
    expect(read.ok && outline(read.items).at(-1)).toEqual(['Other bookmark', 'https://other.example/'])
  })

  it('keeps hostile text as plain text and ignores what it does not know', () => {
    const hostile = [
      '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
      '<DL><p>',
      '<DT><A HREF="https://example.com/" onclick="steal()" ICON="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=">&lt;script&gt;alert(1)&lt;/script&gt;</A>',
      '<DT><A HREF="https://example.com/2">Line one',
      'line two',
      '<DT><H3>Folder <b>bold</b>\u0007</H3>',
      '<DL><p></DL><p>',
      '<script>alert(2)</script>',
      '</DL><p>',
    ].join('\n')
    const read = readBookmarksFile(hostile)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.items[0]).toEqual({ kind: 'link', title: '<script>alert(1)</script>', url: 'https://example.com/', addedAt: undefined })
    expect(read.items[1]).toMatchObject({ title: 'Line one', url: 'https://example.com/2' })
    expect(read.items[2]).toMatchObject({ kind: 'folder', title: 'Folder bold' })
    expect(read.items).toHaveLength(3)
  })

  it('refuses foreign, empty, too deep and too big files', () => {
    const refused = (text: string) => {
      const result = readBookmarksFile(text)
      return result.ok ? 'accepted' : result.error
    }
    expect(refused('{"format":"ze-browser-config"}')).toMatch(/not a bookmarks file/u)
    expect(refused('<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><p>\n</DL><p>')).toBe('The file contains no bookmarks.')
    expect(refused(`<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><p>\n${'<DT><H3>F</H3>\n<DL><p>\n'.repeat(40)}`)).toMatch(
      /nested more than 32 levels/u,
    )
    expect(refused(`<!DOCTYPE NETSCAPE-Bookmark-file-1>\n${'<DL>'.repeat(100_000)}`)).toMatch(/nested more than 32 levels/u)
    const many = `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><p>\n${'<DT><A HREF="https://example.com/">x</A>\n'.repeat(BOOKMARK_LIMITS.nodes + 1)}</DL><p>`
    expect(refused(many)).toMatch(/more than 10,000/u)
  })
})

describe('reading damaged or hostile bookmark files takes a moment at most', () => {
  // Inputs that took minutes with pattern matching that slows down quadratically.
  const HEADER = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><p>\n'
  const timed = (text: string) => {
    const started = performance.now()
    const result = readBookmarksFile(text)
    return { result, milliseconds: performance.now() - started }
  }

  it('unclosed tags, unclosed entries, long attributes and long names', () => {
    const unclosedTags = timed(`${HEADER}${'<a '.repeat(400_000)}`)
    const unclosedEntries = timed(`${HEADER}${'<DT><A HREF="javascript:x">t\n'.repeat(200_000)}</DL><p>`)
    const longAttribute = timed(`${HEADER}<DT><A ${'a'.repeat(2_000_000)} HREF="https://example.com/">Long</A>\n</DL><p>`)
    const longName = timed(`${HEADER}<DT><A HREF="https://example.com/">${'<'.repeat(2_000_000)}</A>\n</DL><p>`)
    for (const run of [unclosedTags, unclosedEntries, longAttribute, longName]) expect(run.milliseconds).toBeLessThan(3000)
    expect(unclosedTags.result).toEqual({ ok: false, error: 'The file contains no bookmarks.' })
    expect(unclosedEntries.result).toEqual({ ok: true, items: [], skipped: 200_000 })
    expect(longAttribute.result.ok && longAttribute.result.items).toEqual([
      { kind: 'link', title: 'Long', url: 'https://example.com/', addedAt: undefined },
    ])
    expect(longName.result.ok && longName.result.items).toMatchObject([{ kind: 'link', url: 'https://example.com/' }])
  })
})

describe('placing imported bookmarks like Chrome', () => {
  const read = readBookmarksFile(CHROME)
  const items = read.ok ? read.items : []

  it('puts the file’s bookmarks-bar items onto an empty bar and the rest into “Imported”', () => {
    const placed = placeImport([], items, ids(), T)
    expect(tree(placed.nodes)).toEqual([
      ['Docs & notes', 'https://docs.example/?a=1&b=2'],
      [
        'News',
        [
          ['Daily', [["Morning 'paper'", 'https://news.example/today']]],
          ['Empty', []],
        ],
      ],
      ['Imported', [['Other bookmark', 'https://other.example/']]],
    ])
    expect(placed).toMatchObject({ onBar: true, folder: 'Imported', bookmarks: 3, folders: 3 })
  })

  it('puts everything onto an empty bar when the file has no bookmarks-bar items', () => {
    const without = items.filter((item) => item.kind !== 'folder' || !item.toolbar)
    const placed = placeImport([], [{ kind: 'folder', title: 'Bookmarks bar', toolbar: true, children: [] }, ...without], ids(), T)
    expect(tree(placed.nodes)).toEqual([['Other bookmark', 'https://other.example/']])
    expect(placed).toMatchObject({ onBar: true, folder: null })
  })

  it('puts everything into a new “Imported (n)” folder when the bar has bookmarks; duplicates are kept', () => {
    const existing = [
      node('kept', null, { url: 'https://other.example/' }),
      node('old', null, { kind: 'folder', title: 'Imported', url: undefined }),
    ]
    const placed = placeImport(existing, items, ids(), T)
    expect(placed).toMatchObject({ onBar: false, folder: 'Imported (1)' })
    const all = [...existing, ...placed.nodes]
    const folder = placed.nodes[0]
    expect(folder).toMatchObject({ parentId: null, kind: 'folder', title: 'Imported (1)' })
    expect(tree(all, folder.id)).toEqual([
      [
        'Bookmarks bar',
        [
          ['Docs & notes', 'https://docs.example/?a=1&b=2'],
          [
            'News',
            [
              ['Daily', [["Morning 'paper'", 'https://news.example/today']]],
              ['Empty', []],
            ],
          ],
        ],
      ],
      ['Other bookmark', 'https://other.example/'],
    ])
    expect(uniqueFolderName([...existing, node('i1', null, { kind: 'folder', title: 'Imported (1)', url: undefined })], 'Imported')).toBe(
      'Imported (2)',
    )
    // Folders are listed before their contents (the database needs the folder first).
    const seen = new Set<string | null>([null, ...existing.map((item) => item.id)])
    for (const item of placed.nodes) {
      expect(seen.has(item.parentId)).toBe(true)
      seen.add(item.id)
    }
  })
})
