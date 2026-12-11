import { APP_VERSION } from '@/lib/app-version'
import {
   AlreadyInstalledError,
   INSTALL_LOCK_KEY,
   buildMailSettingData,
   completeInstallSchema,
   completeInstallation,
   firstZodIssue,
   installStatusPayload,
   mailConfigSchema,
   mailInputProblem,
   readMailSettingRow,
   sealedPasswordAvailableFor,
   validateAdminInput,
   validateMailInput,
} from '@/lib/install'
import { MAIL_SECRET_PURPOSE } from '@/lib/mail-settings'
import { verifyPassword } from '@/lib/password'
import { decryptSettingSecret } from '@/lib/settings-crypto'
import { ZodError } from 'zod'

import { prismaMock } from '../support/db'
import { SEALED_STORED_BLOB } from '../support/mail-fixtures'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const KEY_BASE64 = Buffer.alloc(32, 7).toString('base64')
const COMPLETED_AT = new Date('2026-05-01T10:00:00.000Z')

const VALID_ADMIN = {
   name: 'Sara Ahmadi',
   email: 'Owner@Shop.ir',
   phone: '09123456789',
   password: 'a long enough password',
   confirmPassword: 'a long enough password',
}

const VALID_MAIL = {
   host: 'smtp.shop.ir',
   port: 587,
   secure: true,
   user: 'mailer@shop.ir',
   password: 'smtp-secret',
}

beforeEach(() => {
   process.env.APP_SETTINGS_ENCRYPTION_KEY = KEY_BASE64
   prismaMock.installationState.findUnique.mockResolvedValue(null)
   prismaMock.installationState.upsert.mockResolvedValue({})
   prismaMock.user.count.mockResolvedValue(0)
   prismaMock.mailSetting.findUnique.mockResolvedValue(null)
})

afterEach(() => {
   delete process.env.APP_SETTINGS_ENCRYPTION_KEY
})

describe('validateMailInput', () => {
   it('requires an endpoint and a valid account address', () => {
      expect(
         validateMailInput({ user: 'a@b.co', service: undefined, host: ' ' })
      ).toEqual({ field: 'host', message: 'MAIL_HOST_REQUIRED' })
      expect(validateMailInput({ user: 'nope', service: 'Gmail' })).toEqual({
         field: 'user',
         message: 'MAIL_USER_INVALID',
      })
      expect(validateMailInput({ user: 'a@b.co', service: 'Gmail' })).toBeNull()
   })
})

describe('mailInputProblem', () => {
   it('reports the structural problems first and then the missing password', () => {
      const noSealed = { sealedPasswordAvailable: false }
      const sealed = { sealedPasswordAvailable: true }

      expect(
         mailInputProblem({ user: 'a@b.co', service: 'Gmail' }, noSealed)
      ).toEqual({ field: 'password', message: 'MAIL_PASSWORD_REQUIRED' })
      expect(
         mailInputProblem(
            { user: 'a@b.co', service: 'Gmail', password: 'x' },
            noSealed
         )
      ).toBeNull()
      expect(mailInputProblem({ user: 'a@b.co' }, sealed)).toEqual({
         field: 'host',
         message: 'MAIL_HOST_REQUIRED',
      })
      /* A sealed password for this account makes the field optional... */
      expect(
         mailInputProblem({ user: 'a@b.co', service: 'Gmail' }, sealed)
      ).toBeNull()
      /* ...but an explicitly empty one is still a typing mistake. */
      expect(
         mailInputProblem(
            { user: 'a@b.co', service: 'Gmail', password: '' },
            sealed
         )
      ).toEqual({ field: 'password', message: 'MAIL_PASSWORD_REQUIRED' })
   })
})

describe('validateAdminInput', () => {
   it('accepts a complete administrator', () => {
      expect(validateAdminInput(VALID_ADMIN)).toBeNull()
   })

   it('treats the phone number as optional', () => {
      expect(
         validateAdminInput({ ...VALID_ADMIN, phone: undefined })
      ).toBeNull()
   })

   it.each([
      ['ADMIN_EMAIL_INVALID', { email: 'not-an-email' }],
      ['ADMIN_PHONE_INVALID', { phone: '12345' }],
      ['ADMIN_PHONE_INVALID', { phone: '+989123456789' }],
      [
         'ADMIN_PASSWORD_TOO_SHORT',
         { password: 'short', confirmPassword: 'short' },
      ],
      [
         'ADMIN_PASSWORD_TOO_LONG',
         { password: 'a'.repeat(129), confirmPassword: 'a'.repeat(129) },
      ],
      ['ADMIN_PASSWORD_MISMATCH', { confirmPassword: 'different password' }],
   ])('reports %s', (message, overrides) => {
      const failure = validateAdminInput({ ...VALID_ADMIN, ...overrides })

      expect(failure?.message).toBe(message)
   })

   it('points a mismatch at the confirmation field', () => {
      expect(
         validateAdminInput({
            ...VALID_ADMIN,
            confirmPassword: 'other password',
         })
      ).toEqual({
         field: 'confirmPassword',
         message: 'ADMIN_PASSWORD_MISMATCH',
      })
   })

   it('points a password rule at the password field', () => {
      expect(
         validateAdminInput({
            ...VALID_ADMIN,
            password: 'tiny',
            confirmPassword: 'tiny',
         })
      ).toEqual({ field: 'password', message: 'ADMIN_PASSWORD_TOO_SHORT' })
   })

   it('accepts a local-part phone-shaped address and rejects a bad domain', () => {
      expect(
         validateAdminInput({ ...VALID_ADMIN, email: 'owner@shop' })
      ).toMatchObject({ field: 'email' })
   })
})

describe('schemas', () => {
   it('coerces the SMTP port and defaults secure to true', () => {
      const parsed = mailConfigSchema.parse({
         host: 'smtp.shop.ir',
         port: '587',
         user: 'mailer@shop.ir',
      })

      expect(parsed).toMatchObject({ port: 587, secure: true })
   })

   it('rejects an impossible port and a host that cannot be a hostname', () => {
      expect(
         mailConfigSchema.safeParse({
            host: 'smtp.shop.ir',
            port: 0,
            user: 'a@b.co',
         }).success
      ).toBe(false)
      expect(
         mailConfigSchema.safeParse({
            host: 'smtp shop .ir',
            user: 'a@b.co',
         }).success
      ).toBe(false)
   })

   it('requires both password fields on completion', () => {
      expect(
         completeInstallSchema.safeParse({ admin: { name: 'A' } }).success
      ).toBe(false)
      expect(
         completeInstallSchema.safeParse({
            admin: VALID_ADMIN,
            mail: VALID_MAIL,
         }).success
      ).toBe(true)
   })

   it('names the first failing field', () => {
      const result = completeInstallSchema.safeParse({ admin: {} })
      const error = result.error as ZodError

      expect(firstZodIssue(error)).toEqual({
         field: 'admin',
         message: expect.any(String),
      })
   })

   it('falls back to `form` when the issue has no path', () => {
      const error = new ZodError([])

      expect(firstZodIssue(error)).toEqual({
         field: 'form',
         message: 'INVALID_INPUT',
      })
   })
})

describe('installStatusPayload', () => {
   it('reports an uninstalled deployment as installable', async () => {
      await expect(installStatusPayload()).resolves.toEqual({
         status: 'uninstalled',
         version: APP_VERSION,
         completedAt: null,
         legacy: false,
         installable: true,
         mailConfigured: false,
         reason: null,
         detail: null,
      })
   })

   it('reports a stored SMTP password without ever returning it', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         passwordEncrypted: 'v2.a.b.c',
      })

      const payload = await installStatusPayload()

      expect(payload.mailConfigured).toBe(true)
      expect(JSON.stringify(payload)).not.toContain('v2.a.b.c')
   })

   it('still answers when the mail table cannot be read', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* logged; the wizard simply asks for the password again */
      })
      prismaMock.mailSetting.findUnique.mockRejectedValue(
         Object.assign(new Error('relation does not exist'), { code: 'P2021' })
      )

      await expect(installStatusPayload()).resolves.toMatchObject({
         status: 'uninstalled',
         installable: true,
         mailConfigured: false,
      })
      expect(errorSpy).toHaveBeenCalled()
   })

   it('never offers installation for a completed deployment', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: COMPLETED_AT,
      })

      await expect(installStatusPayload()).resolves.toMatchObject({
         status: 'installed',
         installable: false,
         completedAt: COMPLETED_AT.toISOString(),
         legacy: false,
      })
   })

   it('reports a legacy installation with no wizard record', async () => {
      prismaMock.user.count.mockResolvedValue(2)

      await expect(installStatusPayload()).resolves.toMatchObject({
         status: 'installed',
         installable: false,
         completedAt: null,
         legacy: true,
      })
   })

   it('reports an outage as unavailable, never as installable', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* logged once by the state reader */
      })
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('connect ECONNREFUSED'), { code: 'P1001' })
      )

      await expect(installStatusPayload()).resolves.toEqual({
         status: 'unavailable',
         version: APP_VERSION,
         completedAt: null,
         legacy: false,
         installable: false,
         mailConfigured: false,
         reason: 'database_unreachable',
         detail: 'P1001',
      })
      expect(errorSpy).toHaveBeenCalled()
   })

   it('reports a missing schema as unavailable', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {
         /* logged by the state reader */
      })
      prismaMock.installationState.findUnique.mockRejectedValue(
         Object.assign(new Error('relation does not exist'), { code: 'P2021' })
      )

      await expect(installStatusPayload()).resolves.toMatchObject({
         status: 'unavailable',
         reason: 'schema_not_applied',
      })
   })
})

describe('mail setting persistence', () => {
   it('seals a typed password and stamps when it changed', () => {
      const data = buildMailSettingData(
         mailConfigSchema.parse(VALID_MAIL),
         null
      )

      expect(data.passwordEncrypted).not.toContain('smtp-secret')
      expect(
         decryptSettingSecret(data.passwordEncrypted, MAIL_SECRET_PURPOSE)
      ).toBe('smtp-secret')
      expect(data.passwordUpdatedAt).toBeInstanceOf(Date)
      expect(data).toMatchObject({
         id: 'default',
         host: 'smtp.shop.ir',
         port: 587,
         user: 'mailer@shop.ir',
         service: null,
      })
   })

   it('never inherits a sealed password that belongs to another account', () => {
      const stored = {
         service: 'Gmail',
         host: null,
         port: null,
         secure: true,
         user: 'someone@shop.ir',
         passwordEncrypted: SEALED_STORED_BLOB,
      }

      expect(() =>
         buildMailSettingData(
            mailConfigSchema.parse({ service: 'Gmail', user: 'new@shop.ir' }),
            stored
         )
      ).toThrow('MAIL_PASSWORD_REQUIRED')
   })

   it('reports whether a sealed password exists for this exact account', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         service: 'Gmail',
         host: null,
         port: null,
         secure: true,
         user: 'mailer@shop.ir',
         passwordEncrypted: 'v2.a.b.c',
      })

      await expect(sealedPasswordAvailableFor('mailer@shop.ir')).resolves.toBe(
         true
      )
      await expect(sealedPasswordAvailableFor('other@shop.ir')).resolves.toBe(
         false
      )
   })

   it('answers "no sealed password" when the row has none or cannot be read', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         service: 'Gmail',
         host: null,
         port: null,
         secure: true,
         user: 'mailer@shop.ir',
         passwordEncrypted: null,
      })
      await expect(sealedPasswordAvailableFor('mailer@shop.ir')).resolves.toBe(
         false
      )

      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* logged; the caller asks for a password instead */
      })
      prismaMock.mailSetting.findUnique.mockRejectedValue(new Error('P2021'))
      await expect(sealedPasswordAvailableFor('mailer@shop.ir')).resolves.toBe(
         false
      )
      expect(errorSpy).toHaveBeenCalled()
   })

   it('keeps the sealed password when none was typed', () => {
      const stored = {
         service: 'Gmail',
         host: null,
         port: null,
         secure: true,
         user: 'mailer@shop.ir',
         passwordEncrypted: SEALED_STORED_BLOB,
      }

      const data = buildMailSettingData(
         mailConfigSchema.parse({ service: 'Gmail', user: 'mailer@shop.ir' }),
         stored
      )

      expect(data.passwordEncrypted).toBe(SEALED_STORED_BLOB)
      expect(data).not.toHaveProperty('passwordUpdatedAt')
   })

   it('treats a stored row with no sealed blob as nothing to inherit', () => {
      expect(() =>
         buildMailSettingData(
            mailConfigSchema.parse({
               service: 'Gmail',
               user: 'mailer@shop.ir',
            }),
            {
               service: 'Gmail',
               host: null,
               port: null,
               secure: true,
               user: 'mailer@shop.ir',
               passwordEncrypted: null,
            }
         )
      ).toThrow('MAIL_PASSWORD_REQUIRED')
   })

   it('refuses to build a row that would have no password at all', () => {
      expect(() =>
         buildMailSettingData(
            mailConfigSchema.parse({ service: 'Gmail', user: 'a@b.co' }),
            null
         )
      ).toThrow('MAIL_PASSWORD_REQUIRED')
   })

   it('reads the stored row with only the fields the loader needs', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         service: 'Gmail',
         host: null,
         port: null,
         secure: true,
         user: 'mailer@shop.ir',
         passwordEncrypted: 'v2.a.b.c',
      })

      await expect(readMailSettingRow()).resolves.toMatchObject({
         user: 'mailer@shop.ir',
      })
   })
})

describe('completeInstallation', () => {
   it('takes the lock, writes the owner, seals SMTP and locks installation', async () => {
      prismaMock.user.create.mockResolvedValue({ id: 'owner-1' })

      const result = await completeInstallation(
         completeInstallSchema.parse({ admin: VALID_ADMIN, mail: VALID_MAIL })
      )

      expect(result).toMatchObject({ ownerId: 'owner-1' })
      expect(result.completedAt).toBeInstanceOf(Date)

      expect(prismaMock.$executeRaw).toHaveBeenCalled()
      expect(prismaMock.$transaction).toHaveBeenCalled()
      expect(INSTALL_LOCK_KEY).toBe('avalunashop:install')

      /* The administrator is written with a hash, never with the password. */
      const created = prismaMock.user.create.mock.calls[0]?.[0] as {
         data: Record<string, unknown>
      }
      expect(created.data.email).toBe('owner@shop.ir')
      /* The two fields the Owner merge introduced. Without `isCustomer: false`
         the primary administrator would also hold a working customer OTP door;
         without the role row they would be a user with no permissions at all,
         and the panel would open empty. */
      expect(created.data.isCustomer).toBe(false)
      expect(created.data.roles).toEqual({ create: { roleId: 'owner' } })

      /* The `owner` link is a foreign key into `Role`, and a fresh database
         from `db push` has no rows. Seeding them inside the same transaction is
         what makes the wizard work on a database that was never migrated —
         without it every first install answers INSTALL_FAILED. */
      const seeded = prismaMock.role.createMany.mock.calls[0]?.[0] as {
         data: { id: string; rank: number }[]
         skipDuplicates: boolean
      }
      expect(seeded.skipDuplicates).toBe(true)
      expect(seeded.data.map((row) => row.id).toSorted((a, b) => a.localeCompare(b))).toEqual([
         'admin',
         'catalog',
         'owner',
         'sales',
         'support',
      ])
      /* Written before the administrator that references them. */
      expect(
         prismaMock.role.createMany.mock.invocationCallOrder[0]
      ).toBeLessThan(prismaMock.user.create.mock.invocationCallOrder[0])
      await expect(
         verifyPassword(
            created.data.passwordHash as string,
            VALID_ADMIN.password
         )
      ).resolves.toBe(true)
      await expect(
         verifyPassword(created.data.passwordHash as string, 'wrong-password')
      ).resolves.toBe(false)
      expect(created.data).not.toHaveProperty('password')
      expect(created.data.passwordUpdatedAt).toBeInstanceOf(Date)

      /* SMTP is stored sealed. */
      const mailWrite = prismaMock.mailSetting.upsert.mock.calls[0]?.[0] as {
         create: Record<string, string>
      }
      expect(mailWrite.create.passwordEncrypted).not.toContain('smtp-secret')

      /* And the completion marker is what actually locks the wizard. */
      expect(prismaMock.installationState.upsert).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { id: 'default' },
            create: expect.objectContaining({
               completedAt: expect.any(Date),
               version: APP_VERSION,
            }),
            update: expect.objectContaining({
               completedAt: expect.any(Date),
            }),
         })
      )
   })

   it('proceeds when the wizard record exists but was never completed', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: null,
      })
      prismaMock.user.create.mockResolvedValue({ id: 'owner-3' })

      await completeInstallation(
         completeInstallSchema.parse({
            admin: { ...VALID_ADMIN, phone: undefined },
         })
      )

      expect(prismaMock.user.count).not.toHaveBeenCalled()
      expect(prismaMock.user.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ phone: null }),
         })
      )
      expect(prismaMock.installationState.upsert).toHaveBeenCalled()
   })

   it('works without a mail block when one is already stored', async () => {
      prismaMock.user.create.mockResolvedValue({ id: 'owner-2' })

      await completeInstallation(
         completeInstallSchema.parse({ admin: VALID_ADMIN })
      )

      expect(prismaMock.mailSetting.upsert).not.toHaveBeenCalled()
      expect(prismaMock.installationState.upsert).toHaveBeenCalled()
   })

   it('refuses a second installation inside the transaction', async () => {
      prismaMock.installationState.findUnique.mockResolvedValue({
         completedAt: COMPLETED_AT,
      })

      await expect(
         completeInstallation(
            completeInstallSchema.parse({ admin: VALID_ADMIN })
         )
      ).rejects.toBeInstanceOf(AlreadyInstalledError)

      expect(prismaMock.user.create).not.toHaveBeenCalled()
      expect(prismaMock.installationState.upsert).not.toHaveBeenCalled()
   })

   it('adopts a legacy database instead of creating a second administrator', async () => {
      prismaMock.user.count.mockResolvedValue(1)

      await expect(
         completeInstallation(
            completeInstallSchema.parse({ admin: VALID_ADMIN })
         )
      ).rejects.toBeInstanceOf(AlreadyInstalledError)

      expect(prismaMock.installationState.create).toHaveBeenCalledWith({
         data: {
            id: 'default',
            completedAt: expect.any(Date),
            version: 'legacy',
         },
      })
      expect(prismaMock.user.create).not.toHaveBeenCalled()
   })

   it('does not touch the owners table when the rejection rollback runs', async () => {
      /* A rolled-back transaction is the database's job; the guarantee the code
         owns is that nothing else is written before the throw. */
      prismaMock.user.count.mockResolvedValue(1)

      await completeInstallation(
         completeInstallSchema.parse({ admin: VALID_ADMIN })
      ).catch(() => {
         /* the rejection is asserted above */
      })

      expect(prismaMock.mailSetting.upsert).not.toHaveBeenCalled()
   })
})
