import { BOOKMARK_LIMITS, BOOKMARKS_BAR_TITLE, bookmarkIcon, bookmarkTitle, bookmarkUrl, childrenOf, type BookmarkNode } from './bookmarks'

/**
 * Bookmarks HTML files ("Netscape bookmark file"), the format Chrome, Edge and other browsers use to
 * export and import bookmarks. The writer reproduces Chrome's export; the reader is tolerant of
 * other browsers' variations and uses no HTML engine: nothing in the file is run or loaded.
 */

const HEADER = [
  '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
  '<!-- This is an automatically generated file.',
  '     It will be read and overwritten.',
  '     DO NOT EDIT! -->',
  '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
  '<TITLE>Bookmarks</TITLE>',
  '<H1>Bookmarks</H1>',
]

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Chrome's reader decodes these five in titles and addresses; everything stays on one line. */
function escape(text: string): string {
  return text.replace(/[\r\n]+/gu, ' ').replace(/[&<>"']/gu, (char) => ESCAPES[char])
}

const seconds = (milliseconds: number) => Math.max(0, Math.floor(milliseconds / 1000))

/** All bookmarks as a bookmarks HTML file like Chrome's export: everything inside the bookmarks-bar folder. */
export function writeBookmarksFile(nodes: readonly BookmarkNode[], now: number): string {
  const lines = [...HEADER, '<DL><p>']
  lines.push(
    `    <DT><H3 ADD_DATE="${seconds(now)}" LAST_MODIFIED="${seconds(now)}" PERSONAL_TOOLBAR_FOLDER="true">${BOOKMARKS_BAR_TITLE}</H3>`,
  )
  lines.push('    <DL><p>')
  const write = (parentId: string | null, indent: string) => {
    for (const node of childrenOf(nodes, parentId)) {
      const added = seconds(node.addedAt)
      if (node.kind === 'folder') {
        lines.push(`${indent}<DT><H3 ADD_DATE="${added}" LAST_MODIFIED="${added}">${escape(node.title)}</H3>`)
        lines.push(`${indent}<DL><p>`)
        write(node.id, `${indent}    `)
        lines.push(`${indent}</DL><p>`)
      } else {
        const icon = node.icon ? ` ICON="${escape(node.icon)}"` : ''
        lines.push(`${indent}<DT><A HREF="${escape(node.url ?? '')}" ADD_DATE="${added}"${icon}>${escape(node.title)}</A>`)
      }
    }
  }
  write(null, '        ')
  lines.push('    </DL><p>', '</DL><p>')
  return `${lines.join('\r\n')}\r\n`
}

/** Suggested file name of an export, e.g. `bookmarks_2026-12-20.html`. */
export function bookmarksFileName(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `bookmarks_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.html`
}

export interface FileFolder {
  kind: 'folder'
  title: string
  addedAt?: number
  /** Marked as the bookmarks bar (`PERSONAL_TOOLBAR_FOLDER`). */
  toolbar: boolean
  children: FileItem[]
}

export interface FileLink {
  kind: 'link'
  title: string
  url: string
  icon?: string
  addedAt?: number
}

export type FileItem = FileFolder | FileLink

export type BookmarksFileResult = { ok: true; items: FileItem[]; skipped: number } | { ok: false; error: string }

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }

/** Decodes character references once; unknown or invalid ones stay as they are. */
function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6});/giu, (whole, entity: string) => {
    if (entity[0] !== '#') return NAMED[entity.toLowerCase()] ?? whole
    const code = entity[1] === 'x' || entity[1] === 'X' ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10)
    const valid = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
    return valid ? String.fromCodePoint(code) : whole
  })
}

const isNameChar = (code: number) =>
  (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57) || code === 95 || code === 58 || code === 45
const isSpace = (code: number) => code === 32 || code === 9 || code === 10 || code === 13 || code === 12

/** The attributes of a tag (names in lower case, values decoded once), read in a single pass. */
function attributes(text: string): Map<string, string> {
  const result = new Map<string, string>()
  let index = 0
  while (index < text.length) {
    while (index < text.length && !isNameChar(text.charCodeAt(index))) index += 1
    const start = index
    while (index < text.length && isNameChar(text.charCodeAt(index))) index += 1
    const name = text.slice(start, index).toLowerCase()
    while (index < text.length && isSpace(text.charCodeAt(index))) index += 1
    if (text[index] !== '=') continue
    index += 1
    while (index < text.length && isSpace(text.charCodeAt(index))) index += 1
    let value: string
    const quote = text[index]
    if (quote === '"' || quote === "'") {
      const close = text.indexOf(quote, index + 1)
      value = text.slice(index + 1, close < 0 ? text.length : close)
      index = close < 0 ? text.length : close + 1
    } else {
      const begin = index
      while (index < text.length && !isSpace(text.charCodeAt(index))) index += 1
      value = text.slice(begin, index)
    }
    if (name && !result.has(name)) result.set(name, decode(value))
  }
  return result
}

function addedAt(value: string | undefined): number | undefined {
  if (!value || !/^\d{1,12}$/u.test(value)) return undefined
  const milliseconds = Number(value) * 1000
  return milliseconds <= 8_640_000_000_000_000 ? milliseconds : undefined
}

/** Raw text kept of a name (far more than a name may have once it is shortened). */
const RAW_TITLE = 4 * BOOKMARK_LIMITS.titleLength

const tooMany = `The file contains more than ${BOOKMARK_LIMITS.nodes.toLocaleString('en-US')} bookmarks and folders.`
const tooDeep = `The file has folders nested more than ${BOOKMARK_LIMITS.depth} levels deep.`

/**
 * Reads a bookmarks HTML file in a single pass over the text, so that no file — however damaged or
 * hostile — takes more than a moment (it is read in the main process). Like Chrome's reader it
 * works line by line: a tag, a name and an entry end with their line. Entries that are not web
 * addresses the app can open are skipped and counted; names are shortened to one line; icons that
 * are not small PNG images are left out.
 */
export function readBookmarksFile(input: string): BookmarksFileResult {
  if (input.length > BOOKMARK_LIMITS.fileBytes) return { ok: false, error: 'The file is too large to be a bookmarks file.' }
  const text = input.replace(/^\uFEFF/u, '')
  if (!/<!DOCTYPE\s+NETSCAPE-Bookmark-file-1\s*>/iu.test(text.slice(0, 2048)) && !(/<DL\b/iu.test(text) && /<DT\b/iu.test(text))) {
    return { ok: false, error: 'This is not a bookmarks file. Export bookmarks from Chrome or Edge as an HTML file and choose that file.' }
  }
  const root: FileFolder = { kind: 'folder', title: '', toolbar: false, children: [] }
  /** The folders whose lists are open (`<DL>`), innermost last. */
  const stack: FileFolder[] = []
  /** A folder heading waiting for its list. */
  let pending: FileFolder | null = null
  /** The entry being read: its tag, attributes and name so far. */
  let entry: { tag: 'a' | 'h3'; attributes: string; title: string } | null = null
  let count = 0
  let skipped = 0
  const parent = () => stack[stack.length - 1] ?? root

  /** Ends the entry being read; returns an error when the file is over a limit. */
  const finish = (): string | null => {
    if (!entry) return null
    const { tag, title } = entry
    const attrs = attributes(entry.attributes)
    entry = null
    if (tag === 'h3') {
      if (++count > BOOKMARK_LIMITS.nodes) return tooMany
      const folder: FileFolder = {
        kind: 'folder',
        title: bookmarkTitle(decode(title)),
        addedAt: addedAt(attrs.get('add_date')),
        toolbar: attrs.get('personal_toolbar_folder')?.toLowerCase() === 'true',
        children: [],
      }
      parent().children.push(folder)
      pending = folder
      return null
    }
    pending = null
    const url = bookmarkUrl(attrs.get('href') ?? '')
    if (!url) {
      skipped += 1
      return null
    }
    if (++count > BOOKMARK_LIMITS.nodes) return tooMany
    const icon = bookmarkIcon(attrs.get('icon'))
    parent().children.push({
      kind: 'link',
      title: bookmarkTitle(decode(title)),
      url,
      ...(icon ? { icon } : {}),
      addedAt: addedAt(attrs.get('add_date')),
    })
    return null
  }

  // Positions of the next ">" and line end; they only move forward, so the whole read is linear.
  let nextClose = -1
  let nextLineEnd = -1
  const closeAfter = (index: number) => {
    if (nextClose !== Number.POSITIVE_INFINITY && nextClose < index) {
      const found = text.indexOf('>', index)
      nextClose = found < 0 ? Number.POSITIVE_INFINITY : found
    }
    return nextClose
  }
  const lineEndAfter = (index: number) => {
    if (nextLineEnd < index) {
      const found = text.indexOf('\n', index)
      nextLineEnd = found < 0 ? text.length : found
    }
    return nextLineEnd
  }

  let position = 0
  while (position < text.length) {
    const open = text.indexOf('<', position)
    const textEnd = open < 0 ? text.length : open
    if (entry && position < textEnd) {
      const lineEnd = lineEndAfter(position)
      const stop = Math.min(textEnd, lineEnd)
      if (entry.title.length < RAW_TITLE) entry.title += text.slice(position, Math.min(stop, position + RAW_TITLE - entry.title.length))
      if (lineEnd < textEnd) {
        const error = finish()
        if (error) return { ok: false, error }
      }
    }
    if (open < 0) break
    const close = closeAfter(open)
    if (close === Number.POSITIVE_INFINITY) break
    const lineEnd = lineEndAfter(open)
    if (close > lineEnd) {
      // A tag not closed on its line: the rest of the line holds no tag either.
      const error = finish()
      if (error) return { ok: false, error }
      position = lineEnd + 1
      continue
    }
    position = close + 1
    const inner = text.slice(open + 1, close)
    const closing = inner.startsWith('/')
    const name = /^[a-z][a-z0-9]*/iu.exec(closing ? inner.slice(1) : inner)?.[0].toLowerCase()
    if (!name) continue
    if (name === 'a' || name === 'h3') {
      const error = finish()
      if (error) return { ok: false, error }
      if (!closing) entry = { tag: name, attributes: inner.slice(name.length), title: '' }
      continue
    }
    // Other tags inside a name (such as <b>) are left out of it.
    if (name !== 'dl' && name !== 'dt' && name !== 'dd' && name !== 'hr') continue
    const error = finish()
    if (error) return { ok: false, error }
    if (name === 'dl') {
      if (closing) {
        stack.pop()
      } else {
        if (stack.length > BOOKMARK_LIMITS.depth + 2) return { ok: false, error: tooDeep }
        // The list of the heading just read, or (for the outermost list) the file itself.
        stack.push(pending ?? parent())
      }
      pending = null
    } else if (name === 'dt' && !closing) {
      // A heading followed by another entry instead of a list is an empty folder.
      pending = null
    }
  }
  const error = finish()
  if (error) return { ok: false, error }
  if (root.children.length === 0 && skipped === 0) return { ok: false, error: 'The file contains no bookmarks.' }
  return { ok: true, items: root.children, skipped }
}

export interface ImportPlacement {
  /** New nodes, each folder before its contents. */
  nodes: BookmarkNode[]
  bookmarks: number
  folders: number
  /** Some items went directly onto the bookmarks bar. */
  onBar: boolean
  /** Name of the new folder that received the other items, if one was needed. */
  folder: string | null
}

/** "Imported", or "Imported (1)", "Imported (2)" … when a folder on the bar already has that name (Chrome's rule). */
export function uniqueFolderName(existing: readonly BookmarkNode[], name: string): string {
  const taken = new Set(
    childrenOf(existing, null)
      .filter((node) => node.kind === 'folder')
      .map((node) => node.title),
  )
  if (!taken.has(name)) return name
  for (let number = 1; ; number += 1) if (!taken.has(`${name} (${number})`)) return `${name} (${number})`
}

/**
 * Where imported bookmarks go, like Chrome: with an empty bookmarks bar, the file's bookmarks-bar
 * items go directly onto the bar (all items when the file has none) and the rest into a new folder
 * "Imported"; otherwise everything goes into a new folder "Imported" at the end of the bar, the
 * file's bookmarks-bar folder first. Duplicates are kept.
 */
export function placeImport(
  existing: readonly BookmarkNode[],
  items: readonly FileItem[],
  newId: () => string,
  now: number,
): ImportPlacement {
  const toolbarIndex = items.findIndex((item) => item.kind === 'folder' && item.toolbar)
  const toolbar = toolbarIndex >= 0 ? (items[toolbarIndex] as FileFolder) : null
  const others = items.filter((_, index) => index !== toolbarIndex)
  const barIsEmpty = childrenOf(existing, null).length === 0
  const result: ImportPlacement = { nodes: [], bookmarks: 0, folders: 0, onBar: false, folder: null }
  const add = (item: FileItem, parentId: string | null) => {
    const id = newId()
    if (item.kind === 'folder') {
      result.nodes.push({ id, parentId, kind: 'folder', title: item.title, addedAt: item.addedAt ?? now })
      result.folders += 1
      for (const child of item.children) add(child, id)
    } else {
      result.nodes.push({
        id,
        parentId,
        kind: 'link',
        title: item.title,
        url: item.url,
        ...(item.icon ? { icon: item.icon } : {}),
        addedAt: item.addedAt ?? now,
      })
      result.bookmarks += 1
    }
  }
  let importedId: string | null = null
  const imported = () => {
    if (importedId === null) {
      importedId = newId()
      result.folder = uniqueFolderName(existing, 'Imported')
      result.nodes.push({ id: importedId, parentId: null, kind: 'folder', title: result.folder, addedAt: now })
    }
    return importedId
  }
  const toolbarItems = toolbar?.children ?? []
  if (barIsEmpty && toolbarItems.length > 0) {
    for (const item of toolbarItems) add(item, null)
    result.onBar = true
    for (const item of others) add(item, imported())
  } else if (barIsEmpty) {
    for (const item of others) add(item, null)
    result.onBar = others.length > 0
  } else {
    for (const item of toolbar && toolbarItems.length > 0 ? [toolbar, ...others] : others) add(item, imported())
  }
  return result
}
