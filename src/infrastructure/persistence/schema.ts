import type { AccountAvatar } from '@core/domain/types'
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core'

/**
 * Application database (data/application.db). Holds configuration and saved passwords (encrypted
 * for the Windows user) — never cookies or website data, which Chromium keeps in each account's
 * own profile folder.
 *
 * Changing this file: run `npm run db:generate` to create a new migration in ./migrations.
 * Never edit a migration that has been released (see docs/architecture/persistence.md).
 */

/** Small key/value facts about the database itself (e.g. whether a workspace was created). */
export const meta = sqliteTable('meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
})

export const groups = sqliteTable('groups', {
  id: text('id').primaryKey(),
  position: integer('position').notNull(),
  name: text('name').notNull(),
  collapsed: integer('collapsed', { mode: 'boolean' }).notNull().default(false),
})

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  groupId: text('group_id')
    .notNull()
    .references(() => groups.id, { onDelete: 'restrict' }),
  position: integer('position').notNull(),
  name: text('name').notNull(),
  homeUrl: text('home_url').notNull(),
  siteId: text('site_id').notNull(),
  color: text('color').notNull(),
  avatar: text('avatar', { mode: 'json' }).$type<AccountAvatar>().notNull(),
  icon: text('icon'),
  neverSleep: integer('never_sleep', { mode: 'boolean' }).notNull().default(false),
  notifications: text('notifications').notNull().default('all'),
})

/** Open tabs per account, restored (without loading) on the next start. */
export const tabs = sqliteTable('tabs', {
  id: text('id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  url: text('url').notNull(),
  title: text('title').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(false),
})

/** Application settings, one JSON value per key; unknown keys are ignored and missing keys use defaults. */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
})

/** Remembered answers to website permission requests, per account and website origin. */
export const sitePermissions = sqliteTable(
  'site_permissions',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    origin: text('origin').notNull(),
    permission: text('permission').notNull(),
    allow: integer('allow', { mode: 'boolean' }).notNull(),
    decidedAt: integer('decided_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.origin, table.permission] })],
)

/**
 * Login-data folders of deleted accounts still waiting to be removed from disk (Windows keeps
 * files locked while Chromium uses them). Retried at every start before any session is opened.
 */
export const pendingProfileDeletions = sqliteTable('pending_profile_deletions', {
  accountId: text('account_id').primaryKey(),
  requestedAt: integer('requested_at').notNull(),
})

/**
 * Saved website passwords, per account and exact website origin. `secret` is the password
 * encrypted for the Windows user (Electron safeStorage / DPAPI), base64; it cannot be read on
 * another computer or by another Windows user.
 */
export const savedLogins = sqliteTable(
  'saved_logins',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    origin: text('origin').notNull(),
    username: text('username').notNull(),
    secret: text('secret').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [uniqueIndex('saved_logins_account_origin_username').on(table.accountId, table.origin, table.username)],
)

/**
 * Bookmarks and folders shared by all accounts. `parent_id` is the folder (null: directly on the
 * bookmarks bar) and `position` orders the items of one folder; deleting a folder deletes its contents.
 */
export const bookmarks = sqliteTable(
  'bookmarks',
  {
    id: text('id').primaryKey(),
    parentId: text('parent_id').references((): AnySQLiteColumn => bookmarks.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    /** `link` or `folder`. */
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    url: text('url'),
    /** Small PNG image as a data: URL. */
    icon: text('icon'),
    addedAt: integer('added_at').notNull(),
    /** Account group whose bookmarks bars show it (items directly on the bar only; null: none). */
    groupId: text('group_id').references(() => groups.id, { onDelete: 'set null' }),
  },
  (table) => [index('bookmarks_parent_position').on(table.parentId, table.position)],
)
