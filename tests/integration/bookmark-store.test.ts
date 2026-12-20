import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BOOKMARK_LIMITS, BookmarkError, childrenOf, type BookmarkNode } from '@core/domain/bookmarks'
import { BookmarkStore } from '@infra/persistence/bookmark-store'
import { openDatabase, type AppDatabase } from '@infra/persistence/database'
import { MIGRATIONS } from '@infra/persistence/migrations'
import { loadWorkspace } from '@infra/persistence/workspace-repository'

const FIXTURES = join(import.meta.dirname, '../fixtures')
const ICON =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR42mOQq7jznxLMMGrAqAGjBgwXAwBS3HEfXnXoBQAAAABJRU5ErkJggg=='
let folder: string
const opened: AppDatabase[] = []
let counter = 0
const newId = () => `bm-${++counter}`

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ze-bookmarks-'))
})

afterEach(() => {
  for (const db of opened.splice(0)) db.close()
  rmSync(folder, { recursive: true, force: true })
})

async function open(): Promise<AppDatabase> {
  const db = await openDatabase(join(folder, 'application.db'), { backupsDir: join(folder, 'backups') })
  opened.push(db)
  return db
}

/** Closes the database and opens it again, as after a restart. */
async function reopen(db: AppDatabase): Promise<BookmarkStore> {
  db.close()
  opened.splice(opened.indexOf(db), 1)
  return BookmarkStore.load(await open(), newId)
}

const shape = (nodes: readonly BookmarkNode[]) => nodes.map(({ id, parentId, kind, title, url }) => ({ id, parentId, kind, title, url }))

describe('bookmark store', () => {
  it('keeps bookmarks and nested folders in their order after a restart', async () => {
    const db = await open()
    const store = await BookmarkStore.load(db, newId)
    const docs = store.add({ parentId: null, title: 'Docs', url: 'docs.example', icon: ICON })
    const news = store.addFolder({ parentId: null, title: 'News' })
    const paper = store.add({ parentId: news.id, title: 'Paper', url: 'https://news.example/today?a=1&b=2' })
    const first = store.add({ parentId: news.id, title: 'First', url: 'https://news.example/first', index: 0 })
    const daily = store.addFolder({ parentId: news.id, title: 'Daily' })
    store.move(docs.id, daily.id, 0)
    store.update(paper.id, { title: '  Morning\npaper ', url: 'news.example/morning' })
    expect(childrenOf(store.list(), news.id).map((node) => node.title)).toEqual(['First', 'Morning paper', 'Daily'])

    const restarted = await reopen(db)
    expect(shape(restarted.list())).toEqual(shape(store.list()))
    expect(restarted.get(docs.id)).toMatchObject({ parentId: daily.id, icon: ICON, url: 'https://docs.example/' })
    expect(restarted.get(first.id)?.addedAt).toBeGreaterThan(0)
  })

  it('deletes a folder with everything inside it, also in the database', async () => {
    const db = await open()
    const store = await BookmarkStore.load(db, newId)
    const outer = store.addFolder({ parentId: null, title: 'Outer' })
    const inner = store.addFolder({ parentId: outer.id, title: 'Inner' })
    store.add({ parentId: inner.id, title: 'Deep', url: 'https://example.com/deep' })
    const kept = store.add({ parentId: null, title: 'Kept', url: 'https://example.com/' })
    expect(store.remove(outer.id)).toBe(3)
    expect(store.list().map((node) => node.id)).toEqual([kept.id])
    expect(db.sqlite.prepare('SELECT count(*) AS count FROM bookmarks').get()).toEqual({ count: 1 })
  })

  it('bookmarks a page once and refuses addresses, folders and nesting it cannot keep', async () => {
    const store = await BookmarkStore.load(await open(), newId)
    const page = store.addPage({ title: 'Page', url: 'https://example.com/page' })
    expect(store.addPage({ title: 'Page again', url: 'https://example.com/page' }).id).toBe(page.id)
    expect(store.list()).toHaveLength(1)
    expect(() => store.add({ parentId: null, title: 'Script', url: 'javascript:alert(1)' })).toThrow(BookmarkError)
    expect(() => store.add({ parentId: page.id, title: 'Into a bookmark', url: 'https://example.com/' })).toThrow(
      'This folder no longer exists.',
    )
    expect(() => store.update(page.id, { url: 'file:///C:/' })).toThrow(BookmarkError)
    expect(() => store.remove('missing')).toThrow('This bookmark no longer exists.')
    const folderNode = store.addFolder({ parentId: null, title: ' ' })
    expect(folderNode.title).toBe('New folder')
    expect(() => store.update(folderNode.id, { url: 'https://example.com/' })).toThrow('A folder has no address.')
    expect(() =>
      store.insertAll([{ id: 'orphan', parentId: 'nowhere', kind: 'link', title: 'x', url: 'https://example.com/', addedAt: 1 }]),
    ).toThrow(BookmarkError)
    expect(store.list()).toHaveLength(2)
  })

  it('changes nothing in memory when the database cannot be written', async () => {
    const db = await open()
    const store = await BookmarkStore.load(db, newId)
    store.add({ parentId: null, title: 'Kept', url: 'https://example.com/' })
    const before = store.list()
    const revision = store.getRevision()
    db.sqlite.exec('ALTER TABLE bookmarks RENAME TO bookmarks_unavailable')
    expect(() => store.add({ parentId: null, title: 'Lost', url: 'https://example.com/lost' })).toThrow()
    expect(store.list()).toEqual(before)
    expect(store.getRevision()).toBe(revision)
  })

  it('adds thousands of imported bookmarks in nested folders in one step', async () => {
    const db = await open()
    const store = await BookmarkStore.load(db, newId)
    const imported: BookmarkNode[] = []
    for (let f = 0; f < 20; f += 1) {
      imported.push({ id: `import-f${f}`, parentId: f === 0 ? null : 'import-f0', kind: 'folder', title: `Folder ${f}`, addedAt: 1 })
      for (let b = 0; b < 100; b += 1) {
        imported.push({
          id: `import-f${f}-b${b}`,
          parentId: `import-f${f}`,
          kind: 'link',
          title: `B${b}`,
          url: `https://example.com/${f}/${b}`,
          icon: ICON,
          addedAt: 1,
        })
      }
    }
    let notified = 0
    store.onChange(() => (notified += 1))
    store.insertAll(imported)
    expect(notified).toBe(1)
    expect(store.list()).toHaveLength(2020)
    const restarted = await reopen(db)
    expect(shape(restarted.list())).toEqual(shape(store.list()))
    expect(
      childrenOf(restarted.list(), 'import-f3')
        .map((node) => node.title)
        .slice(0, 3),
    ).toEqual(['B0', 'B1', 'B2'])
    // Icons are kept until their total size limit; the rest have none.
    const withIcons = restarted.list().filter((node) => node.icon).length
    expect(withIcons).toBe(Math.min(2000, Math.floor(BOOKMARK_LIMITS.iconTotalChars / ICON.length)))
    expect(() =>
      store.insertAll(
        Array.from({ length: BOOKMARK_LIMITS.nodes }, (_, index) => ({
          id: `x${index}`,
          parentId: null,
          kind: 'folder' as const,
          title: 'x',
          addedAt: 1,
        })),
      ),
    ).toThrow(/up to 10,000 bookmarks/u)
  })

  it('upgrades a database of schema 2 without bookmarks and keeps its data', async () => {
    const legacy = new DatabaseSync(join(folder, 'application.db'))
    legacy.exec(readFileSync(join(FIXTURES, 'database/schema-v2.sql'), 'utf8'))
    legacy.close()
    const db = await open()
    expect(db.schemaVersion).toBe(MIGRATIONS.length)
    expect(db.backupPath).not.toBeNull()
    expect((await BookmarkStore.load(db, newId)).list()).toEqual([])
    expect((await loadWorkspace(db)).accounts).toHaveLength(3)
  })

  it('opens a database written by the release that introduced bookmarks (synthetic fixture)', async () => {
    const legacy = new DatabaseSync(join(folder, 'application.db'))
    legacy.exec(readFileSync(join(FIXTURES, 'database/schema-v3.sql'), 'utf8'))
    legacy.close()
    const db = await open()
    const store = await BookmarkStore.load(db, newId)
    const titles = (parentId: string | null) => childrenOf(store.list(), parentId).map((node) => node.title)
    expect(titles(null)).toEqual(['Documentation', 'News', 'Empty folder'])
    expect(titles('bm-fixture-news')).toEqual(['Daily', 'Forum'])
    expect(store.get('bm-fixture-paper')).toMatchObject({
      parentId: 'bm-fixture-daily',
      url: 'https://news.example/today?edition=1&lang=en',
    })
    expect(store.get('bm-fixture-docs')?.icon).toBe(ICON)
    expect((await loadWorkspace(db)).accounts).toHaveLength(3)
  })
})
