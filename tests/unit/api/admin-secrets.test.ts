import {
   DELETE as secretsDELETE,
   GET as secretsGET,
   PUT as secretsPUT,
} from '@/app/api/admin/secrets/route'
import {
   SECRET_DEFINITIONS,
   isKnownSecretKey,
   listSecrets,
   readSecret,
   sealSecretValue,
   unsealSecretValue,
} from '@/lib/app-secrets'
import { encryptSettingSecret } from '@/lib/settings-crypto'

import {
   ADMIN,
   USER,
   json,
   mockUserReads,
   prismaMock,
   silenceConsole,
   statusOf,
} from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

/* A fixed 32-byte key, the same shape `settings-crypto.test.ts` uses. Scoped to
   this file: the global setup deliberately leaves the variable unset so the
   "not configured" paths are reachable elsewhere. */
const KEY_BASE64 = Buffer.alloc(32, 7).toString('base64')

beforeEach(() => {
   process.env.APP_SETTINGS_ENCRYPTION_KEY = KEY_BASE64
   silenceConsole()
   mockUserReads(prismaMock, null)
   prismaMock.appSecret.findMany.mockResolvedValue([])
   prismaMock.appSecret.findUnique.mockResolvedValue(null)
})

afterEach(() => {
   vi.unstubAllEnvs()
   process.env.APP_SETTINGS_ENCRYPTION_KEY = KEY_BASE64
})

describe('AppSecret sealing', () => {
   it('round-trips a value under its own key', () => {
      const sealed = sealSecretValue('tabapay-merchant-key', 'merchant-123')

      expect(sealed.startsWith('v2.')).toBe(true)
      expect(sealed).not.toContain('merchant-123')
      expect(unsealSecretValue('tabapay-merchant-key', sealed)).toBe(
         'merchant-123'
      )
   })

   it('refuses a ciphertext moved to another key', () => {
      const sealed = sealSecretValue('tabapay-merchant-key', 'merchant-123')

      /* The AAD binds the blob to the row; a copy-paste must not open. */
      expect(() => unsealSecretValue('sms-api-key', sealed)).toThrow()
   })

   it('knows which keys exist, and only those', () => {
      expect(isKnownSecretKey('smtp-password')).toBe(true)
      expect(isKnownSecretKey('made-up-key')).toBe(false)
   })
})

describe('readSecret', () => {
   it('prefers the sealed row over the environment', async () => {
      prismaMock.appSecret.findUnique.mockResolvedValue({
         key: 'tabapay-merchant-key',
         isActive: true,
         valueEncrypted: sealSecretValue('tabapay-merchant-key', 'from-panel'),
      })
      vi.stubEnv('TABAPAY_MERCHANT_KEY', 'from-env')

      await expect(readSecret('tabapay-merchant-key')).resolves.toBe(
         'from-panel'
      )
   })

   it('falls back to the environment when no row exists', async () => {
      vi.stubEnv('SMS_API_KEY', 'env-key')

      await expect(readSecret('sms-api-key')).resolves.toBe('env-key')
   })

   it('ignores a deactivated row and uses the environment', async () => {
      prismaMock.appSecret.findUnique.mockResolvedValue({
         key: 'sms-api-key',
         isActive: false,
         valueEncrypted: sealSecretValue('sms-api-key', 'disabled-value'),
      })
      vi.stubEnv('SMS_API_KEY', 'env-key')

      await expect(readSecret('sms-api-key')).resolves.toBe('env-key')
   })

   it('reports null when nobody set it, which is not an empty string', async () => {
      vi.stubEnv('SMS_API_KEY', '')

      await expect(readSecret('sms-api-key')).resolves.toBeNull()
   })

   it('reports the environment when the row cannot be unsealed', async () => {
      prismaMock.appSecret.findUnique.mockResolvedValue({
         key: 'sms-api-key',
         isActive: true,
         /* Sealed under a different key: the deployment rotated without
            keeping the previous one. */
         valueEncrypted: encryptSettingSecret('old', {
            table: 'Other',
            idColumn: 'id',
            id: 'x',
            column: 'y',
         }),
      })
      vi.stubEnv('SMS_API_KEY', 'env-key')

      await expect(readSecret('sms-api-key')).resolves.toBe('env-key')
   })

   it('answers the environment when the table is missing entirely', async () => {
      prismaMock.appSecret.findUnique.mockRejectedValue(
         new Error('relation "AppSecret" does not exist')
      )
      vi.stubEnv('SMS_API_KEY', 'env-key')

      await expect(readSecret('sms-api-key')).resolves.toBe('env-key')
   })

   it('reports null for an unknown key rather than guessing', async () => {
      await expect(readSecret('nope')).rejects.toThrow('UNKNOWN_SECRET_KEY')
   })
})

describe('listSecrets', () => {
   it('lists every registered key with a source, never a value', async () => {
      prismaMock.appSecret.findMany.mockResolvedValue([
         {
            key: 'smtp-password',
            isActive: true,
            valueUpdatedAt: new Date('2026-12-13T10:00:00.000Z'),
            updatedBy: 'owner-1',
         },
      ])
      vi.stubEnv('SMS_API_KEY', 'env-key')

      const rows = await listSecrets()

      expect(rows).toHaveLength(SECRET_DEFINITIONS.length)
      expect(JSON.stringify(rows)).not.toContain('valueEncrypted')

      const smtp = rows.find((row) => row.key === 'smtp-password')
      expect(smtp).toMatchObject({
         source: 'database',
         isActive: true,
         updatedBy: 'owner-1',
      })
      expect(smtp?.updatedAt).toBe('2026-12-13T10:00:00.000Z')

      const sms = rows.find((row) => row.key === 'sms-api-key')
      expect(sms?.source).toBe('environment')

      const blob = rows.find((row) => row.key === 'blob-read-write-token')
      expect(blob?.source).toBe('missing')
   })

   it('still lists everything when the table cannot be read', async () => {
      prismaMock.appSecret.findMany.mockRejectedValue(new Error('missing table'))

      const rows = await listSecrets()

      expect(rows).toHaveLength(SECRET_DEFINITIONS.length)
      expect(rows.every((row) => row.source !== 'database')).toBe(true)
   })
})

describe('GET /api/admin/secrets', () => {
   it('refuses anyone without the owner role', async () => {
      await expect(statusOf(secretsGET(json({}, USER)))).resolves.toBe(403)
   })

   it('lists the keys without any secret in the body', async () => {
      vi.stubEnv('SMS_API_KEY', 'env-key')

      const response = await secretsGET(
         new Request('http://localhost/api/admin/secrets', { headers: ADMIN })
      )

      expect(response.status).toBe(200)
      const payload = (await response.json()) as { secrets: unknown[] }
      expect(payload.secrets).toHaveLength(SECRET_DEFINITIONS.length)
      expect(JSON.stringify(payload)).not.toContain('env-key')
      expect(response.headers.get('cache-control')).toBe('no-store')
   })

   it('answers 500 when the list itself fails to build', async () => {
      const spy = vi
         .spyOn(await import('@/lib/app-secrets'), 'listSecrets')
         .mockRejectedValueOnce(new Error('boom'))

      const response = await secretsGET(
         new Request('http://localhost/api/admin/secrets', { headers: ADMIN })
      )

      expect(response.status).toBe(500)
      spy.mockRestore()
   })
})

describe('PUT /api/admin/secrets', () => {
   it('refuses anyone without the owner role', async () => {
      await expect(
         statusOf(secretsPUT(json({ key: 'smtp-password', value: 'x' }, USER)))
      ).resolves.toBe(403)
   })

   it('seals the value, writes the row, and records the audit entry', async () => {
      prismaMock.appSecret.upsert.mockResolvedValue({ key: 'smtp-password' })

      const response = await secretsPUT(
         json({ key: 'smtp-password', value: 'the-smtp-password' }, ADMIN)
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         saved: true,
         key: 'smtp-password',
      })

      const written = prismaMock.appSecret.upsert.mock.calls[0][0] as {
         where: { key: string }
         create: { valueEncrypted: string; label: string; group: string }
      }
      expect(written.where.key).toBe('smtp-password')
      expect(written.create.label).toBe('گذرواژهٔ SMTP')
      expect(written.create.group).toBe('mail')
      expect(written.create.valueEncrypted.startsWith('v2.')).toBe(true)
      expect(written.create.valueEncrypted).not.toContain('the-smtp-password')

      const audit = prismaMock.auditLog.create.mock.calls[0][0] as {
         data: { action: string; entityId: string; metadata: unknown }
      }
      expect(audit.data.action).toBe('SECRET_SET')
      expect(audit.data.entityId).toBe('smtp-password')
      expect(JSON.stringify(audit.data)).not.toContain('the-smtp-password')
   })

   it('refuses a key that is not on the registered list', async () => {
      const response = await secretsPUT(
         json({ key: 'somewhere-to-hide-a-secret', value: 'x' }, ADMIN)
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
         message: 'UNKNOWN_SECRET_KEY',
      })
      expect(prismaMock.appSecret.upsert).not.toHaveBeenCalled()
   })

   it('refuses an empty value instead of storing one', async () => {
      const response = await secretsPUT(
         json({ key: 'smtp-password', value: '' }, ADMIN)
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
         message: 'INVALID_SECRET',
      })
      expect(prismaMock.appSecret.upsert).not.toHaveBeenCalled()
   })

   it('answers 400 for a body that is not JSON', async () => {
      const response = await secretsPUT(
         new Request('http://localhost/api/admin/secrets', {
            method: 'PUT',
            headers: { 'content-type': 'application/json', ...ADMIN },
            body: '{bad',
         })
      )

      expect(response.status).toBe(400)
   })

   it('says the encryption key is missing rather than failing generically', async () => {
      vi.stubEnv('APP_SETTINGS_ENCRYPTION_KEY', '')

      const response = await secretsPUT(
         json({ key: 'smtp-password', value: 'x' }, ADMIN)
      )

      expect(response.status).toBe(503)
      await expect(response.json()).resolves.toEqual({
         message: 'ENCRYPTION_KEY_NOT_CONFIGURED',
      })
   })

   it('answers 500 when the write itself fails', async () => {
      prismaMock.appSecret.upsert.mockRejectedValue(new Error('deadlock'))

      const response = await secretsPUT(
         json({ key: 'smtp-password', value: 'x' }, ADMIN)
      )

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'SECRETS_SAVE_FAILED',
      })
   })
})

describe('DELETE /api/admin/secrets', () => {
   it('refuses anyone without the owner role', async () => {
      await expect(
         statusOf(secretsDELETE(json({ key: 'sms-api-key' }, USER)))
      ).resolves.toBe(403)
   })

   it('removes the row so the environment takes over again', async () => {
      prismaMock.appSecret.deleteMany.mockResolvedValue({ count: 1 })

      const response = await secretsDELETE(json({ key: 'sms-api-key' }, ADMIN))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ removed: 1 })

      const audit = prismaMock.auditLog.create.mock.calls[0][0] as {
         data: { action: string; entityId: string }
      }
      expect(audit.data.action).toBe('SECRET_DELETE')
      expect(audit.data.entityId).toBe('sms-api-key')
   })

   it('does nothing, and records nothing, when the key had no row', async () => {
      prismaMock.appSecret.deleteMany.mockResolvedValue({ count: 0 })

      const response = await secretsDELETE(json({ key: 'sms-api-key' }, ADMIN))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ removed: 0 })
      expect(prismaMock.auditLog.create).not.toHaveBeenCalled()
   })

   it('refuses a key that is not registered', async () => {
      const response = await secretsDELETE(json({ key: 'other' }, ADMIN))

      expect(response.status).toBe(400)
      expect(prismaMock.appSecret.deleteMany).not.toHaveBeenCalled()
   })

   it('answers 400 for a malformed body', async () => {
      const response = await secretsDELETE(
         new Request('http://localhost/api/admin/secrets', {
            method: 'DELETE',
            headers: { 'content-type': 'application/json', ...ADMIN },
            body: '{bad',
         })
      )

      expect(response.status).toBe(400)
   })

   it('answers 500 when the delete fails', async () => {
      prismaMock.appSecret.deleteMany.mockRejectedValue(new Error('locked'))

      const response = await secretsDELETE(json({ key: 'sms-api-key' }, ADMIN))

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toEqual({
         message: 'SECRETS_DELETE_FAILED',
      })
   })
})
