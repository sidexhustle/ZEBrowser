import { describe, expect, it } from 'vitest'
import { BACKUP_LIMITS, BACKUP_VERSION, createBackup, parseBackup } from '@core/domain/backup'
import { normalizeUrl } from '@core/domain/navigation'
import { DEFAULT_SETTINGS, type WorkspaceConfig } from '@core/domain/types'
import { commandSchemas } from '@core/ipc/contract'
import { notificationRequestSchema } from '@core/ipc/notifications'
import { uniquePath } from '@infra/browser/file-names'

/**
 * Pure security rules (`npm run test:security` runs these together with the end-to-end security
 * tests in tests/security): untrusted files, addresses, file names and UI commands.
 */
const config: WorkspaceConfig = {
  groups: [{ id: 'g-social', name: 'Social', collapsed: false }],
  accounts: [
    {
      id: 'acc-1',
      groupId: 'g-social',
      siteId: 'facebook',
      name: 'Personal',
      homeUrl: 'https://facebook.com/',
      color: 'blue',
      avatar: { kind: 'initials', text: 'P' },
      neverSleep: false,
      notifications: 'all',
    },
  ],
  settings: { ...DEFAULT_SETTINGS, theme: 'light', sidebarWidth: 300 },
}

describe('configuration backups are untrusted input', () => {
  it('rejects files from newer versions, foreign files and unsafe identifiers', () => {
    const newer = { ...createBackup(config), version: BACKUP_VERSION + 1 }
    expect(parseBackup(JSON.stringify(newer))).toMatchObject({ ok: false, errors: [expect.stringContaining('newer version')] })
    expect(parseBackup('{"format":"something-else"}')).toMatchObject({ ok: false })
    expect(parseBackup('not json')).toMatchObject({ ok: false })
    const traversal = createBackup({ ...config, accounts: [{ ...config.accounts[0], id: '../../Windows' }] })
    expect(parseBackup(JSON.stringify(traversal))).toMatchObject({ ok: false, errors: [expect.stringContaining('invalid id')] })
  })

  it('drops pictures that are not small images, with a warning', () => {
    const bad = createBackup({
      ...config,
      accounts: [{ ...config.accounts[0], avatar: { kind: 'image', src: 'data:text/html;base64,PHNjcmlwdD4=' } }],
    })
    const result = parseBackup(JSON.stringify(bad))
    expect(result.ok && result.config.accounts[0].avatar).toEqual({ kind: 'initials', text: undefined })
    expect(result.ok && result.warnings.join()).toMatch(/picture/u)
    expect(parseBackup('x'.repeat(BACKUP_LIMITS.fileBytes + 1))).toMatchObject({ ok: false })
  })
})

describe('addresses', () => {
  it('accepts web addresses and host names, rejects everything else', () => {
    expect(normalizeUrl('facebook.com')).toBe('https://facebook.com/')
    expect(normalizeUrl('http://127.0.0.1:8080/x')).toBe('http://127.0.0.1:8080/x')
    expect(normalizeUrl('file:///C:/Windows/win.ini')).toBeNull()
    expect(normalizeUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeUrl('two words')).toBeNull()
  })
})

describe('download file names', () => {
  it('never overwrites existing files and strips folder parts and invalid characters', () => {
    const taken = new Set(['/d/report.pdf', '/d/report (1).pdf'].map((path) => path.replace(/\//gu, '\\')))
    const exists = (path: string) => taken.has(path.replace(/\//gu, '\\'))
    expect(uniquePath('/d', 'report.pdf', exists).replace(/\\/gu, '/')).toBe('/d/report (2).pdf')
    expect(uniquePath('/d', '..\\..\\evil.exe', () => false).replace(/\\/gu, '/')).toBe('/d/evil.exe')
    expect(uniquePath('/d', 'a<b>:c?.txt', () => false).replace(/\\/gu, '/')).toBe('/d/a_b__c_.txt')
    expect(uniquePath('/d', '...', () => false).replace(/\\/gu, '/')).toBe('/d/download')
  })
})

describe('commands from the app UI', () => {
  it('are accepted only with valid identifiers, sizes, picture types and no unknown fields', () => {
    const valid = commandSchemas['account:select'].safeParse({ accountId: 'acc-1' })
    expect(valid.success).toBe(true)
    expect(commandSchemas['account:select'].safeParse({ accountId: '../../Windows' }).success).toBe(false)
    expect(commandSchemas['account:select'].safeParse({}).success).toBe(false)
    const tooLong = { accountId: 'acc-1', tabId: 'tab-1', input: 'x'.repeat(BACKUP_LIMITS.urlLength + 1) }
    expect(commandSchemas['tab:navigate'].safeParse(tooLong).success).toBe(false)
    const draft = {
      groupId: '',
      name: 'Personal',
      homeUrl: 'https://example.com/',
      color: 'blue',
      avatar: { kind: 'image', src: 'data:image/png;base64,iVBORw0KGgo=' },
      neverSleep: false,
      notifications: 'all',
    }
    expect(commandSchemas['account:add'].safeParse({ draft }).success).toBe(true)
    // SVG pictures can carry scripts; only bitmap images are accepted.
    const svg = { ...draft, avatar: { kind: 'image', src: 'data:image/svg+xml;base64,PHN2Zz4=' } }
    expect(commandSchemas['account:add'].safeParse({ draft: svg }).success).toBe(false)
    expect(commandSchemas['state:get'].safeParse({ extra: true }).success).toBe(false)
    expect(commandSchemas['settings:update'].safeParse({ patch: { sleepAfterMinutes: -1 } }).success).toBe(false)
  })

  describe('website notification input', () => {
    it('is bounded and cannot supply account identifiers, files or native toast XML', () => {
      const request = {
        token: 'b660f538-0b26-468b-a916-82d451454ccf',
        clientId: '1',
        title: 'Inbox',
        body: 'A new message',
        tag: 'inbox',
        silent: false,
        requireInteraction: false,
      }
      expect(notificationRequestSchema.safeParse(request).success).toBe(true)
      expect(notificationRequestSchema.safeParse({ ...request, accountId: 'other-account' }).success).toBe(false)
      expect(notificationRequestSchema.safeParse({ ...request, icon: 'file:///private.txt' }).success).toBe(false)
      expect(notificationRequestSchema.safeParse({ ...request, toastXml: '<toast/>' }).success).toBe(false)
      expect(notificationRequestSchema.safeParse({ ...request, title: 'x'.repeat(257) }).success).toBe(false)
      expect(notificationRequestSchema.safeParse({ ...request, token: 'forged' }).success).toBe(false)
    })
  })
})
