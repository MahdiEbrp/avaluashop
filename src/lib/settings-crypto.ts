import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const LEGACY_VERSION = 'v1'
const CURRENT_VERSION = 'v2'

/**
 * Which stored secret a ciphertext belongs to.
 *
 * The authenticated additional data (AAD) binds a ciphertext to one column of
 * one row: a blob moved by hand — or by a bug that copies gateway credentials
 * into the shipping-carrier table — no longer decrypts, so a misrouted secret
 * fails closed instead of silently working for the wrong integration.
 */
export interface SettingSecretPurpose {
   /** The Prisma table that owns the value, e.g. `PaymentProvider`. */
   table: string
   /** The unique column that identifies the row, e.g. `code`. */
   idColumn: string
   /** That column's stored value for the row. */
   id: string
   /** The encrypted column, e.g. `credentialsEncrypted`. */
   column: string
}

/**
 * Key rotation: `APP_SETTINGS_ENCRYPTION_KEY` encrypts; every key in
 * `APP_SETTINGS_ENCRYPTION_KEY_PREVIOUS` (comma-separated) is still accepted
 * for decryption, so a compromised key can be replaced without the operator
 * having to re-enter every stored credential in the same deploy.
 */
function primaryKey(): string {
   const raw = process.env.APP_SETTINGS_ENCRYPTION_KEY
   if (!raw) throw new Error('APP_SETTINGS_ENCRYPTION_KEY is not configured')

   return raw
}

/** Encryption only ever uses the current key; previous keys are read-only. */
function encryptionKey(): Buffer {
   return decodeKey(primaryKey())
}

/** Decryption walks the current key first, then every rotated-out key. */
function decryptionKeys(): Buffer[] {
   const previous = (process.env.APP_SETTINGS_ENCRYPTION_KEY_PREVIOUS ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)

   return [primaryKey(), ...previous].map((value) => decodeKey(value))
}

function decodeKey(raw: string): Buffer {
   const key = /^[a-f0-9]{64}$/i.test(raw)
      ? Buffer.from(raw, 'hex')
      : Buffer.from(raw, 'base64')

   if (key.length !== 32) {
      throw new Error(
         'APP_SETTINGS_ENCRYPTION_KEY must encode exactly 32 bytes'
      )
   }

   return key
}

function encodePurpose(purpose: SettingSecretPurpose): Buffer {
   return Buffer.from(
      [purpose.table, purpose.idColumn, purpose.id, purpose.column].join(
         '\u001F'
      ),
      'utf8'
   )
}

/**
 * Encrypt a server-side setting before persisting it.
 *
 * `v2` binds the ciphertext to `purpose`; the same ciphertext also authenticates
 * its own context, so a blob cannot be replayed under another purpose.
 */
export function encryptSettingSecret(
   value: string,
   purpose: SettingSecretPurpose
) {
   if (!value) throw new Error('SETTING_SECRET_REQUIRED')

   const key = encryptionKey()
   const iv = randomBytes(12)
   const cipher = createCipheriv(ALGORITHM, key, iv)
   cipher.setAAD(encodePurpose(purpose))

   const ciphertext = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
   ])

   return [
      CURRENT_VERSION,
      iv.toString('base64'),
      cipher.getAuthTag().toString('base64'),
      ciphertext.toString('base64'),
   ].join('.')
}

function decryptWithKeys(
   key: Buffer,
   iv: Buffer,
   tag: Buffer,
   ciphertext: Buffer,
   purpose?: SettingSecretPurpose
): string {
   const decipher = createDecipheriv(ALGORITHM, key, iv)
   decipher.setAuthTag(tag)
   if (purpose) decipher.setAAD(encodePurpose(purpose))

   return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
   ]).toString('utf8')
}

/**
 * Decrypt a secret only in trusted server-side modules.
 *
 * `purpose` is required for anything written by `v2`. Rows written before AAD
 * existed are still `v1` and are read with the legacy, unbound layout so an
 * in-place upgrade never breaks a live deployment; re-saving the setting from
 * the admin panel rewrites the row as `v2`.
 */
export function decryptSettingSecret(
   value: string,
   purpose?: SettingSecretPurpose
) {
   const [version, iv, tag, ciphertext, ...extra] = value.split('.')
   if (!iv || !tag || !ciphertext || extra.length > 0) {
      throw new Error('INVALID_ENCRYPTED_SETTING')
   }

   const ivBytes = Buffer.from(iv, 'base64')
   const tagBytes = Buffer.from(tag, 'base64')
   const ciphertextBytes = Buffer.from(ciphertext, 'base64')

   if (version === CURRENT_VERSION) {
      if (!purpose) throw new Error('INVALID_ENCRYPTED_SETTING')

      for (const key of decryptionKeys()) {
         try {
            return decryptWithKeys(
               key,
               ivBytes,
               tagBytes,
               ciphertextBytes,
               purpose
            )
         } catch {
            /* Try the previous key before reporting a malformed blob. */
         }
      }

      throw new Error('INVALID_ENCRYPTED_SETTING')
   }

   if (version === LEGACY_VERSION) {
      for (const key of decryptionKeys()) {
         try {
            return decryptWithKeys(key, ivBytes, tagBytes, ciphertextBytes)
         } catch {
            /* Same rotation walk as above. */
         }
      }
   }

   throw new Error('INVALID_ENCRYPTED_SETTING')
}

/** Whether a stored blob still uses the pre-AAD layout. */
export function isLegacySettingSecret(value: string): boolean {
   return value.split('.', 1)[0] === LEGACY_VERSION
}
