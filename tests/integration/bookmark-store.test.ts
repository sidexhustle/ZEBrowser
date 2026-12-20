import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BOOKMARK_LIMITS, BookmarkError, childrenOf, type BookmarkNode } from '@core/domain/bookmarks'
import { BookmarkStore } from '@infra/persistence/bookmark-store'
import { openDatabase, type AppDatabase } from '@infra/persistence/database'
import { MIGRATIONS } from '@infra/persistence/migrations'
import { loadWorkspace, SqliteWorkspaceRepository } from '@infra/persistence/workspace-repository'
import { DEFAULT_SETTINGS } from '@core/domain/types'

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
    const page = store.addPage({ title: 'Page', url: 'https://example.com/page', groupId: null })
    expect(store.addPage({ title: 'Page again', url: 'https://example.com/page', groupId: null }).id).toBe(page.id)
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

  it('changes, removes and fills in icons; a page icon goes only to bookmarks of that address without one', async () => {
    const db = await open()
    const store = await BookmarkStore.load(db, newId)
    const plain = store.add({ parentId: null, title: 'Plain', url: 'https://example.com/page' })
    const twin = store.add({ parentId: null, title: 'Twin', url: 'https://example.com/page' })
    const chosen = store.add({ parentId: null, title: 'Chosen', url: 'https://example.com/page', icon: ICON })
    const other = store.add({ parentId: null, title: 'Other', url: 'https://example.com/other' })
    const folder = store.addFolder({ parentId: null, title: 'Folder' })
    // The website icon of the page (another 16×16 PNG).
    const other16 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGPQn+dCEmIY1TCqYfhqAAAOjhEQZMSaiQAAAABJRU5ErkJggg=='
    expect(store.setPageIcon('https://example.com/page', other16)).toBe(2)
    expect([store.get(plain.id)?.icon, store.get(twin.id)?.icon, store.get(chosen.id)?.icon, store.get(other.id)?.icon]).toEqual([
      other16,
      other16,
      ICON,
      undefined,
    ])
    expect(store.setPageIcon('https://example.com/page', ICON)).toBe(0)
    expect(store.setPageIcon('https://example.com/other', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(0)
    store.update(chosen.id, { icon: null })
    expect(store.get(chosen.id)?.icon).toBeUndefined()
    store.update(other.id, { icon: ICON })
    expect(() => store.update(other.id, { icon: 'data:image/png;base64,AAAA' })).toThrow('This image cannot be used as a bookmark icon.')
    expect(() => store.update(folder.id, { icon: ICON })).toThrow('A folder has no icon.')
    const restarted = await reopen(db)
    expect(restarted.get(other.id)?.icon).toBe(ICON)
    expect(restarted.get(chosen.id)?.icon).toBeUndefined()
    // Checking a large insert changes nothing.
    const imported: BookmarkNode[] = [{ id: 'x1', parentId: 'nowhere', kind: 'folder', title: 'x', addedAt: 1 }]
    expect(() => restarted.checkInsert(imported)).toThrow(BookmarkError)
    expect(restarted.list()).toHaveLength(5)
  })

  it('keeps groups of items on the bar; a deleted group leaves its bookmarks without a group; several items move and go together', async () => {
    const db = await open()
    const workspace = new SqliteWorkspaceRepository(db)
    const groups = (names: string[]) => ({
      groups: names.map((name) => ({ id: name, name, collapsed: false })),
      accounts: [],
      settings: DEFAULT_SETTINGS,
      lastAccountId: null,
      tabs: {},
      initialized: true,
    })
    workspace.save(groups(['g1', 'g2']))
    const store = await BookmarkStore.load(db, newId)
    const work = store.addFolder({ parentId: null, title: 'Work', groupId: 'g1' })
    const inside = store.add({ parentId: work.id, title: 'Inside', url: 'https://example.com/inside' })
    const loose = store.add({ parentId: null, title: 'Loose', url: 'https://example.com/loose' })
    const page = store.addPage({ title: 'Page', url: 'https://example.com/inside', groupId: 'g2' })
    // The same address in another group is a new bookmark; in the same group it is found again.
    expect(page.id).not.toBe(inside.id)
    expect(store.addPage({ title: 'Again', url: 'https://example.com/inside', groupId: 'g1' }).id).toBe(inside.id)
    store.setGroup([loose.id], 'g2')
    expect(() => store.setGroup([inside.id], 'g2')).toThrow('Only bookmarks and folders on the bookmarks bar have a group.')
    let restarted = await reopen(db)
    expect(restarted.get(work.id)?.groupId).toBe('g1')
    expect(restarted.get(loose.id)?.groupId).toBe('g2')
    expect(restarted.get(inside.id)?.groupId).toBeUndefined()

    // Deleting group g2: the database clears it, and the store does too.
    const db2 = opened.at(-1) as AppDatabase
    new SqliteWorkspaceRepository(db2).save(groups(['g1']))
    restarted.retainGroups(new Set(['g1']))
    expect([restarted.get(loose.id)?.groupId, restarted.get(page.id)?.groupId]).toEqual([undefined, undefined])
    restarted = await reopen(db2)
    expect([restarted.get(loose.id)?.groupId, restarted.get(page.id)?.groupId, restarted.get(work.id)?.groupId]).toEqual([
      undefined,
      undefined,
      'g1',
    ])

    // Several at once: into the folder, in tree order; then deleted together.
    restarted.moveMany([page.id, loose.id], work.id, 0)
    expect(childrenOf(restarted.list(), work.id).map((node) => node.title)).toEqual(['Loose', 'Page', 'Inside'])
    expect(restarted.removeMany([loose.id, page.id])).toBe(2)
    restarted = await reopen(opened.at(-1) as AppDatabase)
    expect(restarted.list().map((node) => node.title)).toEqual(['Work', 'Inside'])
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

  it('upgrades bookmarks of 1.6/1.7 to no group, and opens a database of 1.8.0 with groups (synthetic fixtures)', async () => {
    let legacy = new DatabaseSync(join(folder, 'application.db'))
    legacy.exec(readFileSync(join(FIXTURES, 'database/schema-v3.sql'), 'utf8'))
    legacy.close()
    let db = await open()
    expect((await BookmarkStore.load(db, newId)).list().some((node) => node.groupId !== undefined)).toBe(false)
    db.close()
    opened.splice(opened.indexOf(db), 1)
    rmSync(join(folder, 'application.db'), { force: true })

    legacy = new DatabaseSync(join(folder, 'application.db'))
    legacy.exec(readFileSync(join(FIXTURES, 'database/schema-v4.sql'), 'utf8'))
    legacy.close()
    db = await open()
    expect(db.schemaVersion).toBe(MIGRATIONS.length)
    const store = await BookmarkStore.load(db, newId)
    expect([store.get('bm-fixture-docs')?.groupId, store.get('bm-fixture-news')?.groupId, store.get('bm-fixture-empty')?.groupId]).toEqual([
      'grp-social',
      'grp-forum',
      undefined,
    ])
    // A group deleted in the database leaves its bookmarks without a group.
    db.sqlite.exec("DELETE FROM accounts WHERE group_id = 'grp-forum'; DELETE FROM groups WHERE id = 'grp-forum'")
    expect(db.sqlite.prepare("SELECT group_id FROM bookmarks WHERE id = 'bm-fixture-news'").get()).toEqual({ group_id: null })
  })
})
