import { describe, expect, it } from 'vitest'
import { createBackup, PASSWORD_ENVELOPE, parseBackup, parsePortableLogins, type ProtectedPasswords } from '@core/domain/backup'
import { DEFAULT_SETTINGS, type WorkspaceConfig } from '@core/domain/types'
import { openPasswords, sealPasswords, VaultError } from '@infra/backup/vault'

const config: WorkspaceConfig = {
  groups: [{ id: 'g1', name: 'Social', collapsed: false }],
  accounts: [
    {
      id: 'acc-1',
      groupId: 'g1',
      siteId: 'linkedin',
      name: 'Personal',
      homeUrl: 'https://www.linkedin.com/',
      color: 'blue',
      avatar: { kind: 'image', src: 'data:image/webp;base64,UklGRg==' },
      neverSleep: false,
      notifications: 'all',
    },
  ],
  settings: DEFAULT_SETTINGS,
}
const logins = [{ accountId: 'acc-1', origin: 'https://www.linkedin.com', username: 'alice', password: 'correct horse', updatedAt: 1 }]

describe('protected saved passwords in backups', () => {
  it('round-trip only with the file password; the file shows no password', async () => {
    const sealed = await sealPasswords(logins, 'file password 1')
    const text = JSON.stringify(createBackup(config, new Date(), sealed))
    expect(text).not.toContain('correct horse')
    expect(text).not.toContain('alice')
    const parsed = parseBackup(text)
    expect(parsed.ok && parsed.preview.passwords).toBe(1)
    const envelope = (parsed.ok && parsed.passwords) as ProtectedPasswords
    const opened = await openPasswords(envelope, 'file password 1')
    expect(parsePortableLogins(opened, 1, new Set(['acc-1']), false)).toEqual(logins)
    await expect(openPasswords(envelope, 'wrong password!')).rejects.toBeInstanceOf(VaultError)
  })

  it('detect changes to the protected data or its visible header', async () => {
    const sealed = await sealPasswords(logins, 'file password 1')
    const flipped = Buffer.from(sealed.data, 'base64')
    flipped[0] ^= 1
    await expect(openPasswords({ ...sealed, data: flipped.toString('base64') }, 'file password 1')).rejects.toBeInstanceOf(VaultError)
    await expect(openPasswords({ ...sealed, count: 2 }, 'file password 1')).rejects.toBeInstanceOf(VaultError)
  })

  it('refuse other parameters before any work, and damaged or foreign entries after decryption', () => {
    const envelope: ProtectedPasswords = {
      count: 1,
      cipher: 'aes-256-gcm',
      kdf: 'scrypt',
      N: PASSWORD_ENVELOPE.N,
      r: 8,
      p: 1,
      salt: Buffer.alloc(16).toString('base64'),
      iv: Buffer.alloc(12).toString('base64'),
      tag: Buffer.alloc(16).toString('base64'),
      data: Buffer.alloc(32).toString('base64'),
    }
    const file = (passwords: unknown) => JSON.stringify({ ...createBackup(config), passwords })
    expect(parseBackup(file(envelope)).ok).toBe(true)
    for (const changed of [
      { N: 2 ** 30 },
      { r: 1 },
      { cipher: 'aes-128-cbc' },
      { salt: 'AAAA' },
      { iv: '!!!!' },
      { extra: 1 },
      { count: -1 },
    ]) {
      const result = parseBackup(file({ ...envelope, ...changed }))
      expect(result.ok ? 'accepted' : result.errors).toEqual(['The saved passwords in the file are damaged.'])
    }
    const ids = new Set(['acc-1'])
    expect(parsePortableLogins({ logins }, 2, ids, false)).toBeNull()
    expect(parsePortableLogins({ logins: [{ ...logins[0], accountId: 'acc-2' }] }, 1, ids, false)).toBeNull()
    expect(parsePortableLogins({ logins: [{ ...logins[0], origin: 'http://www.linkedin.com' }] }, 1, ids, false)).toBeNull()
    expect(parsePortableLogins({ logins: [{ ...logins[0], origin: 'http://127.0.0.1:8080' }] }, 1, ids, true)).toHaveLength(1)
  })

  it('still import format 1 and files saved by Notepad with a byte order mark; refuse newer formats', () => {
    const v1 = JSON.stringify({ ...createBackup(config), version: 1, passwords: { ignored: true } })
    const result = parseBackup(`\uFEFF${v1}`)
    expect(result.ok && result.passwords).toBeNull()
    expect(result.ok && result.config.accounts[0].avatar).toEqual(config.accounts[0].avatar)
    const newer = parseBackup(JSON.stringify({ ...createBackup(config), version: 3 }))
    expect(newer.ok ? [] : newer.errors[0]).toContain('newer version')
    const fraction = parseBackup(JSON.stringify({ ...createBackup(config), version: 1.5 }))
    expect(fraction.ok ? [] : fraction.errors[0]).toContain('not supported')
  })
})
