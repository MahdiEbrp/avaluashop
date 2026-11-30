import {
   type SettingSecretPurpose,
   decryptSettingSecret,
   encryptSettingSecret,
   isLegacySettingSecret,
} from '@/lib/settings-crypto'
import { createCipheriv } from 'node:crypto'

const KEY_BASE64 = Buffer.alloc(32, 7).toString('base64')
const KEY_HEX = Buffer.alloc(32, 11).toString('hex')

const TABAPAY: SettingSecretPurpose = {
   table: 'PaymentProvider',
   idColumn: 'code',
   id: 'tabapay',
   column: 'credentialsEncrypted',
}

const CARRIER: SettingSecretPurpose = {
   ...TABAPAY,
   table: 'ShippingCarrier',
   id: 'post',
}

beforeEach(() => {
   process.env.APP_SETTINGS_ENCRYPTION_KEY = KEY_BASE64
})

afterEach(() => {
   delete process.env.APP_SETTINGS_ENCRYPTION_KEY
   delete process.env.APP_SETTINGS_ENCRYPTION_KEY_PREVIOUS
})

/** A blob in the pre-AAD (`v1`) layout, as an existing row holds it. */
function legacyBlob(value: string, key = Buffer.from(KEY_BASE64, 'base64')) {
   /* Encrypting without AAD through the same primitive is the only way to build
      a v1 row now; the layout is what the old code wrote. */
   const iv = Buffer.alloc(12, 3)
   const cipher = createCipheriv('aes-256-gcm', key, iv)
   const ciphertext = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
   ])

   return [
      'v1',
      iv.toString('base64'),
      cipher.getAuthTag().toString('base64'),
      ciphertext.toString('base64'),
   ].join('.')
}

describe('settings-crypto', () => {
   it('round-trips a secret and never stores it in the clear', () => {
      const blob = encryptSettingSecret('merchant-key-abcdef', TABAPAY)

      expect(decryptSettingSecret(blob, TABAPAY)).toBe('merchant-key-abcdef')
      expect(blob).not.toContain('merchant-key-abcdef')
      expect(blob.split('.')).toHaveLength(4)
      expect(blob.startsWith('v2.')).toBe(true)
   })

   it('derives the same key from a hex-encoded secret', () => {
      process.env.APP_SETTINGS_ENCRYPTION_KEY = KEY_HEX
      const blob = encryptSettingSecret('hex-keyed', TABAPAY)

      expect(decryptSettingSecret(blob, TABAPAY)).toBe('hex-keyed')
   })

   it('uses a fresh IV for every encryption', () => {
      const blobs = new Set(
         Array.from({ length: 50 }, () =>
            encryptSettingSecret('same-value', TABAPAY)
         )
      )

      expect(blobs.size).toBe(50)
   })

   it('refuses an empty secret', () => {
      expect(() => encryptSettingSecret('', TABAPAY)).toThrow(
         'SETTING_SECRET_REQUIRED'
      )
   })

   it('refuses to work without a key', () => {
      delete process.env.APP_SETTINGS_ENCRYPTION_KEY

      expect(() => encryptSettingSecret('x', TABAPAY)).toThrow(
         'APP_SETTINGS_ENCRYPTION_KEY is not configured'
      )
   })

   it.each([
      ['a short key', 'tooshort'],
      ['a key of the wrong length', Buffer.alloc(16, 1).toString('base64')],
   ])('refuses %s', (_label, key) => {
      process.env.APP_SETTINGS_ENCRYPTION_KEY = key

      expect(() => encryptSettingSecret('x', TABAPAY)).toThrow(
         'APP_SETTINGS_ENCRYPTION_KEY must encode exactly 32 bytes'
      )
   })

   it('encrypts with the current key only, but refuses a malformed previous key while decrypting', () => {
      process.env.APP_SETTINGS_ENCRYPTION_KEY_PREVIOUS = 'tooshort'
      /* Writing never looks at the rotated-out keys, so a typo there cannot
         break a settings save. */
      const blob = encryptSettingSecret('x', TABAPAY)

      expect(() => decryptSettingSecret(blob, TABAPAY)).toThrow(
         'APP_SETTINGS_ENCRYPTION_KEY must encode exactly 32 bytes'
      )
   })

   it('rejects a tampered ciphertext', () => {
      const parts = encryptSettingSecret('original', TABAPAY).split('.')
      parts[3] = Buffer.from('tampered').toString('base64')

      expect(() => decryptSettingSecret(parts.join('.'), TABAPAY)).toThrow()
   })

   it('rejects a tampered auth tag', () => {
      const parts = encryptSettingSecret('original', TABAPAY).split('.')
      parts[2] = Buffer.alloc(16, 1).toString('base64')

      expect(() => decryptSettingSecret(parts.join('.'), TABAPAY)).toThrow()
   })

   it('rejects a blob encrypted with a different key', () => {
      const blob = encryptSettingSecret('original', TABAPAY)
      process.env.APP_SETTINGS_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString(
         'base64'
      )

      expect(() => decryptSettingSecret(blob, TABAPAY)).toThrow(
         'INVALID_ENCRYPTED_SETTING'
      )
   })

   it('binds a ciphertext to its row, so it cannot be moved to another one', () => {
      const blob = encryptSettingSecret('merchant-key', TABAPAY)

      /* Same key, different table/row/column: the AAD no longer matches. */
      expect(() => decryptSettingSecret(blob, CARRIER)).toThrow(
         'INVALID_ENCRYPTED_SETTING'
      )
      expect(() =>
         decryptSettingSecret(blob, { ...TABAPAY, id: 'zarinpal' })
      ).toThrow('INVALID_ENCRYPTED_SETTING')
      expect(() =>
         decryptSettingSecret(blob, { ...TABAPAY, column: 'webhookSecret' })
      ).toThrow('INVALID_ENCRYPTED_SETTING')
   })

   it('requires the purpose for a v2 blob', () => {
      const blob = encryptSettingSecret('merchant-key', TABAPAY)

      expect(() => decryptSettingSecret(blob)).toThrow(
         'INVALID_ENCRYPTED_SETTING'
      )
   })

   it('rotates the key while still reading the previous one', () => {
      const previous = Buffer.alloc(32, 4).toString('base64')
      const blob = encryptSettingSecret('rotating', TABAPAY)

      process.env.APP_SETTINGS_ENCRYPTION_KEY = previous
      process.env.APP_SETTINGS_ENCRYPTION_KEY_PREVIOUS = ` ${KEY_BASE64} ,`

      expect(decryptSettingSecret(blob, TABAPAY)).toBe('rotating')
   })

   it('reads a pre-AAD row after the upgrade and never marks a v2 row as legacy', () => {
      const blob = legacyBlob('old-merchant-key')

      expect(isLegacySettingSecret(blob)).toBe(true)
      expect(decryptSettingSecret(blob, TABAPAY)).toBe('old-merchant-key')
      expect(isLegacySettingSecret(encryptSettingSecret('x', TABAPAY))).toBe(
         false
      )
   })

   it('tries every key before giving up on a legacy blob', () => {
      const other = Buffer.alloc(32, 6).toString('base64')
      const blob = legacyBlob(
         'written-with-the-previous-key',
         Buffer.from(other, 'base64')
      )
      process.env.APP_SETTINGS_ENCRYPTION_KEY_PREVIOUS = other

      expect(decryptSettingSecret(blob, TABAPAY)).toBe(
         'written-with-the-previous-key'
      )
      /* `v1` rows carry no AAD, so the purpose is optional for them: an old row
         stays readable for a module that has not adopted the binding yet. */
      expect(decryptSettingSecret(blob)).toBe('written-with-the-previous-key')
   })

   it.each([
      ['an unknown version', 'v9.a.b.c'],
      ['a single segment', 'garbage'],
      ['an empty IV', 'v1..b.c'],
      ['a trailing segment', 'v1.a.b.c.d'],
   ])('rejects %s', (_label, blob) => {
      expect(() => decryptSettingSecret(blob, TABAPAY)).toThrow(
         'INVALID_ENCRYPTED_SETTING'
      )
   })
})
