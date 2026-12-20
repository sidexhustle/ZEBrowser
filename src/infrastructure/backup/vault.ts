import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'
import { PASSWORD_ENVELOPE, type ProtectedPasswords } from '@core/domain/backup'
import type { PortableLogin } from '@core/domain/logins'

/** Minimum length of the password that protects saved passwords in an exported file. */
export const FILE_PASSWORD_MIN = 10
/** scrypt with N = 2^17 and r = 8 needs 128 MiB; Node.js refuses more than 32 MiB unless allowed. */
const SCRYPT_MAXMEM = 256 * 1024 * 1024
const { N, r, p } = PASSWORD_ENVELOPE

/** Wrong file password, or the protected part of the file was changed. */
export class VaultError extends Error {}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize('NFC'), salt, 32, { N, r, p, maxmem: SCRYPT_MAXMEM }, (error, key) => (error ? reject(error) : resolve(key))),
  )
}

/** Binds the visible header (count and parameters) to the encrypted data. */
const associatedData = (count: number) => Buffer.from(`ze-browser-config/2/passwords/${count}/aes-256-gcm/scrypt/${N}/${r}/${p}`, 'utf8')

export async function sealPasswords(logins: readonly PortableLogin[], password: string): Promise<ProtectedPasswords> {
  const salt = randomBytes(PASSWORD_ENVELOPE.saltBytes)
  const iv = randomBytes(PASSWORD_ENVELOPE.ivBytes)
  const key = await deriveKey(password, salt)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(associatedData(logins.length))
  const data = Buffer.concat([cipher.update(JSON.stringify({ logins }), 'utf8'), cipher.final()])
  return {
    count: logins.length,
    cipher: 'aes-256-gcm',
    kdf: 'scrypt',
    N,
    r,
    p,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  }
}

/** Decrypts saved passwords; the envelope must already be validated (parseBackup). */
export async function openPasswords(envelope: ProtectedPasswords, password: string): Promise<unknown> {
  const key = await deriveKey(password, Buffer.from(envelope.salt, 'base64'))
  let text: string
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'))
    decipher.setAAD(associatedData(envelope.count))
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'))
    text = Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]).toString('utf8')
  } catch {
    throw new VaultError('The file password is not correct, or the file was changed.')
  }
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new VaultError('The saved passwords in the file are damaged.')
  }
}
