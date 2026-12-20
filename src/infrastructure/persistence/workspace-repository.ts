import { currentSiteId } from '@core/domain/sites'
import { ACCOUNT_COLORS, SITE_ICONS, type Account, type AccountAvatar, type AccountColor, type SiteIconKey } from '@core/domain/types'
import { normalizeSettings } from '@core/domain/settings'
import type { StoredTabs, WorkspaceRecord, WorkspaceRepository } from '@modules/workspace/ports'
import { asc, eq, notInArray, sql } from 'drizzle-orm'
import type { AppDatabase, SqlQuery } from './database'
import { accounts, groups, meta, settings, tabs } from './schema'

const AVATAR_IMAGE = /^data:image\/(png|jpeg|webp|gif);base64,/u

function toAvatar(value: unknown): AccountAvatar {
  if (typeof value === 'object' && value !== null) {
    const avatar = value as Record<string, unknown>
    if (avatar.kind === 'image' && typeof avatar.src === 'string' && AVATAR_IMAGE.test(avatar.src))
      return { kind: 'image', src: avatar.src }
    if (avatar.kind === 'initials') return { kind: 'initials', text: typeof avatar.text === 'string' ? avatar.text.slice(0, 2) : undefined }
  }
  return { kind: 'initials' }
}

/** Reads the saved workspace. Values written by older or newer versions are tolerated. */
export async function loadWorkspace(db: AppDatabase): Promise<WorkspaceRecord> {
  const { orm } = db
  const groupRows = await orm.select().from(groups).orderBy(asc(groups.position))
  const accountRows = await orm.select().from(accounts).orderBy(asc(accounts.position))
  const tabRows = await orm.select().from(tabs).orderBy(asc(tabs.accountId), asc(tabs.position))
  const settingRows = await orm.select().from(settings)
  const initialized = await orm.select().from(meta).where(eq(meta.key, 'initialized')).get()
  const lastAccount = await orm.select().from(meta).where(eq(meta.key, 'lastAccountId')).get()

  const accountList: Account[] = accountRows.map((row) => ({
    id: row.id,
    groupId: row.groupId,
    // A website removed from the list of known sites: the account shows its address instead.
    siteId: currentSiteId(row.siteId, row.homeUrl),
    name: row.name,
    homeUrl: row.homeUrl,
    color: (ACCOUNT_COLORS as readonly string[]).includes(row.color) ? (row.color as AccountColor) : 'blue',
    avatar: toAvatar(row.avatar),
    icon: row.icon && (SITE_ICONS as readonly string[]).includes(row.icon) ? (row.icon as SiteIconKey) : undefined,
    neverSleep: row.neverSleep,
    notifications: row.notifications === 'badge-only' || row.notifications === 'off' ? row.notifications : 'all',
  }))

  const tabMap: Record<string, StoredTabs> = {}
  for (const row of tabRows) {
    const entry = (tabMap[row.accountId] ??= { tabs: [], activeTabId: null })
    entry.tabs.push({ id: row.id, url: row.url, title: row.title })
    if (row.active) entry.activeTabId = row.id
  }

  return {
    groups: groupRows.map((row) => ({ id: row.id, name: row.name, collapsed: row.collapsed })),
    accounts: accountList,
    settings: normalizeSettings(Object.fromEntries(settingRows.map((row) => [row.key, row.value]))),
    lastAccountId: lastAccount?.value || null,
    tabs: tabMap,
    initialized: initialized?.value === '1',
  }
}

const upsertMeta = (db: AppDatabase, key: string, value: string) =>
  db.orm
    .insert(meta)
    .values({ key, value })
    .onConflictDoUpdate({ target: meta.key, set: { value: sql`excluded.value` } })

/**
 * Saves the whole workspace in one transaction. Rows are updated in place (never deleted and
 * re-created) so data that references accounts — remembered site permissions — is preserved;
 * only accounts and groups that no longer exist are deleted.
 */
export class SqliteWorkspaceRepository implements WorkspaceRepository {
  constructor(private readonly db: AppDatabase) {}

  save(record: WorkspaceRecord): void {
    const { orm } = this.db
    const queries: SqlQuery[] = []
    if (record.groups.length > 0) {
      queries.push(
        orm
          .insert(groups)
          .values(record.groups.map((group, position) => ({ id: group.id, position, name: group.name, collapsed: group.collapsed })))
          .onConflictDoUpdate({
            target: groups.id,
            set: { position: sql`excluded.position`, name: sql`excluded.name`, collapsed: sql`excluded.collapsed` },
          }),
      )
    }
    if (record.accounts.length > 0) {
      queries.push(
        orm
          .insert(accounts)
          .values(
            record.accounts.map((account, position) => ({
              id: account.id,
              groupId: account.groupId,
              position,
              name: account.name,
              homeUrl: account.homeUrl,
              siteId: account.siteId,
              color: account.color,
              avatar: account.avatar,
              icon: account.icon ?? null,
              neverSleep: account.neverSleep,
              notifications: account.notifications,
            })),
          )
          .onConflictDoUpdate({
            target: accounts.id,
            set: {
              groupId: sql`excluded.group_id`,
              position: sql`excluded.position`,
              name: sql`excluded.name`,
              homeUrl: sql`excluded.home_url`,
              siteId: sql`excluded.site_id`,
              color: sql`excluded.color`,
              avatar: sql`excluded.avatar`,
              icon: sql`excluded.icon`,
              neverSleep: sql`excluded.never_sleep`,
              notifications: sql`excluded.notifications`,
            },
          }),
      )
    }
    const accountIds = record.accounts.map((account) => account.id)
    queries.push(accountIds.length > 0 ? orm.delete(accounts).where(notInArray(accounts.id, accountIds)) : orm.delete(accounts))
    const groupIds = record.groups.map((group) => group.id)
    queries.push(groupIds.length > 0 ? orm.delete(groups).where(notInArray(groups.id, groupIds)) : orm.delete(groups))

    queries.push(orm.delete(tabs))
    const tabRows = Object.entries(record.tabs).flatMap(([accountId, stored]) =>
      accountIds.includes(accountId)
        ? stored.tabs.map((tab, position) => ({
            id: tab.id,
            accountId,
            position,
            url: tab.url,
            title: tab.title,
            active: tab.id === stored.activeTabId,
          }))
        : [],
    )
    // In chunks: many tabs must not exceed SQLite's limit of values per statement.
    for (let start = 0; start < tabRows.length; start += 500) queries.push(orm.insert(tabs).values(tabRows.slice(start, start + 500)))

    queries.push(
      orm
        .insert(settings)
        .values(Object.entries(record.settings).map(([key, value]) => ({ key, value: value as unknown })))
        .onConflictDoUpdate({ target: settings.key, set: { value: sql`excluded.value` } }),
    )
    queries.push(upsertMeta(this.db, 'initialized', record.initialized ? '1' : '0'))
    queries.push(upsertMeta(this.db, 'lastAccountId', record.lastAccountId ?? ''))
    this.db.transaction(queries)
  }
}
