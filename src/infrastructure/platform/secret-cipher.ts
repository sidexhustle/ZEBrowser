import { safeStorage } from 'electron'
import type { SecretCipher } from '../persistence/login-store'

/** Saved passwords are encrypted for the current Windows user (DPAPI through Electron safeStorage). */
export const windowsUserCipher: SecretCipher = {
  available: () => safeStorage.isEncryptionAvailable(),
  encrypt: (text) => safeStorage.encryptString(text).toString('base64'),
  decrypt: (secret) => safeStorage.decryptString(Buffer.from(secret, 'base64')),
}
