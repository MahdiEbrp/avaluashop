import {
   MAIL_SECRET_PURPOSE,
   MAIL_SETTING_ID,
   assembleMailConfiguration,
   databaseMailConfiguration,
   environmentMailConfiguration,
   isMailPasswordConfigured,
   loadMailConfiguration,
   preferMailConfiguration,
   sealMailPassword,
   unsealMailPassword,
} from '@/lib/mail-settings'
import { decryptSettingSecret } from '@/lib/settings-crypto'

const KEY_BASE64 = Buffer.alloc(32, 7).toString('base64')

const MAIL_ENV_KEYS = [
   'MAIL_SMTP_USER',
   'MAIL_SMTP_PASS',
   'MAIL_SMTP_SERVICE',
   'MAIL_SMTP_HOST',
   'MAIL_SMTP_PORT',
   'MAIL_SMTP_SECURE',
   'MAIL_SMTP_TLS_REJECT_UNAUTHORIZED',
   'MAIL_SMTP_TLS_CIPHER',
] as const

beforeEach(() => {
   process.env.APP_SETTINGS_ENCRYPTION_KEY = KEY_BASE64

   for (const key of MAIL_ENV_KEYS) Reflect.deleteProperty(process.env, key)
})

afterEach(() => {
   delete process.env.APP_SETTINGS_ENCRYPTION_KEY
   delete process.env.APP_SETTINGS_ENCRYPTION_KEY_PREVIOUS

   for (const key of MAIL_ENV_KEYS) Reflect.deleteProperty(process.env, key)
})

function storedRow(overrides: Record<string, unknown> = {}) {
   return {
      service: 'Gmail',
      host: null,
      port: null,
      secure: true,
      user: 'mailer@shop.ir',
      passwordEncrypted: sealMailPassword('smtp-secret'),
      ...overrides,
   }
}

describe('sealing the SMTP password', () => {
   it('binds the ciphertext to the MailSetting row and column', () => {
      const sealed = sealMailPassword('smtp-secret')

      expect(sealed.startsWith('v2.')).toBe(true)
      expect(sealed).not.toContain('smtp-secret')
      expect(unsealMailPassword(sealed)).toBe('smtp-secret')
      expect(decryptSettingSecret(sealed, MAIL_SECRET_PURPOSE)).toBe(
         'smtp-secret'
      )
      /* The AAD refuses a blob lifted from another row or column. */
      expect(() =>
         decryptSettingSecret(sealed, {
            ...MAIL_SECRET_PURPOSE,
            column: 'credentialsEncrypted',
         })
      ).toThrow('INVALID_ENCRYPTED_SETTING')
   })

   it('refuses to seal an empty password, so a row can never lack a secret', () => {
      expect(() => sealMailPassword('')).toThrow('SETTING_SECRET_REQUIRED')
   })

   it('reports whether a stored password exists without decrypting it', () => {
      expect(isMailPasswordConfigured(null)).toBe(false)
      expect(isMailPasswordConfigured()).toBe(false)
      expect(isMailPasswordConfigured({ passwordEncrypted: null })).toBe(false)
      expect(isMailPasswordConfigured({ passwordEncrypted: '' })).toBe(false)
      expect(isMailPasswordConfigured({ passwordEncrypted: 'v2.a.b.c' })).toBe(
         true
      )
   })
})

describe('environmentMailConfiguration', () => {
   it('returns null without a user and a pass', () => {
      expect(environmentMailConfiguration()).toBeNull()

      process.env.MAIL_SMTP_USER = 'mailer@shop.ir'
      expect(environmentMailConfiguration()).toBeNull()

      process.env.MAIL_SMTP_PASS = 'secret'
      expect(environmentMailConfiguration()).not.toBeNull()
   })

   it('maps every supported variable and keeps secure-by-default TLS', () => {
      process.env.MAIL_SMTP_USER = ' mailer@shop.ir '
      process.env.MAIL_SMTP_PASS = 'secret'
      process.env.MAIL_SMTP_SERVICE = ' Gmail '
      process.env.MAIL_SMTP_HOST = 'smtp.shop.ir'
      process.env.MAIL_SMTP_PORT = '587'
      process.env.MAIL_SMTP_SECURE = 'false'
      process.env.MAIL_SMTP_TLS_REJECT_UNAUTHORIZED = 'false'
      process.env.MAIL_SMTP_TLS_CIPHER = 'TLS_AES_256_GCM_SHA384'

      expect(environmentMailConfiguration()).toEqual({
         user: 'mailer@shop.ir',
         pass: 'secret',
         service: 'Gmail',
         host: 'smtp.shop.ir',
         port: 587,
         secure: false,
         rejectUnauthorized: false,
         cipher: 'TLS_AES_256_GCM_SHA384',
         source: 'environment',
      })
   })

   it('ignores blank optional values and an unusable port', () => {
      process.env.MAIL_SMTP_USER = 'mailer@shop.ir'
      process.env.MAIL_SMTP_PASS = 'secret'
      process.env.MAIL_SMTP_SERVICE = ' '.repeat(3)
      process.env.MAIL_SMTP_HOST = ''
      process.env.MAIL_SMTP_PORT = 'not-a-port'
      process.env.MAIL_SMTP_TLS_CIPHER = '  '

      const configuration = environmentMailConfiguration()

      expect(configuration).toEqual({
         user: 'mailer@shop.ir',
         pass: 'secret',
         secure: true,
         rejectUnauthorized: true,
         source: 'environment',
      })
      expect(configuration).not.toHaveProperty('port')
   })

   it.each(['0', '70000', '-1', 'not-a-port'])(
      'rejects the out-of-range port %s',
      (port) => {
         process.env.MAIL_SMTP_USER = 'mailer@shop.ir'
         process.env.MAIL_SMTP_PASS = 'secret'
         process.env.MAIL_SMTP_PORT = port

         expect(environmentMailConfiguration()).not.toHaveProperty('port')
      }
   )
})

describe('databaseMailConfiguration', () => {
   it('unseals a complete stored row', () => {
      process.env.MAIL_SMTP_TLS_CIPHER = 'TLS_AES_256_GCM_SHA384'

      expect(databaseMailConfiguration(storedRow())).toEqual({
         user: 'mailer@shop.ir',
         pass: 'smtp-secret',
         service: 'Gmail',
         secure: true,
         rejectUnauthorized: true,
         cipher: 'TLS_AES_256_GCM_SHA384',
         source: 'database',
      })
   })

   it('carries host, port and the transport security flags', () => {
      const configuration = databaseMailConfiguration(
         storedRow({
            service: null,
            host: 'smtp.shop.ir',
            port: 465,
            secure: false,
         })
      )

      expect(configuration).toMatchObject({
         host: 'smtp.shop.ir',
         port: 465,
         secure: false,
      })
      expect(configuration).not.toHaveProperty('service')
   })

   it.each([
      ['no row', null],
      ['no user', { user: null }],
      ['no endpoint', { service: null, host: null }],
      ['blank user', { user: ' '.repeat(3) }],
   ])('reports null for an incomplete row (%s)', (_label, overrides) => {
      const row = overrides === null ? null : storedRow(overrides)

      expect(databaseMailConfiguration(row)).toBeNull()
   })

   it('reports null when no password is stored', () => {
      const row = storedRow()

      expect(
         databaseMailConfiguration({ ...row, passwordEncrypted: null })
      ).toBeNull()
   })

   it('reports null instead of throwing when the key no longer decrypts', () => {
      /* Sealed with the original key, then the key changes underneath it. */
      const sealed = sealMailPassword('smtp-secret')
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* logged, then reported as "not configured" */
      })

      process.env.APP_SETTINGS_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString(
         'base64'
      )

      expect(
         databaseMailConfiguration(storedRow({ passwordEncrypted: sealed }))
      ).toBeNull()
      expect(errorSpy).toHaveBeenCalled()
   })
})

describe('preferMailConfiguration', () => {
   it('prefers the stored row and falls back to the environment', () => {
      process.env.MAIL_SMTP_USER = 'env@shop.ir'
      process.env.MAIL_SMTP_PASS = 'env-secret'
      process.env.MAIL_SMTP_HOST = 'smtp.env.ir'

      expect(preferMailConfiguration(storedRow())?.source).toBe('database')
      expect(preferMailConfiguration(null)?.source).toBe('environment')
      expect(preferMailConfiguration(null)?.user).toBe('env@shop.ir')
   })

   it('uses the environment when the stored row is unusable', () => {
      process.env.MAIL_SMTP_USER = 'env@shop.ir'
      process.env.MAIL_SMTP_PASS = 'env-secret'
      process.env.MAIL_SMTP_HOST = 'smtp.env.ir'

      expect(
         preferMailConfiguration(storedRow({ passwordEncrypted: null }))?.user
      ).toBe('env@shop.ir')
   })

   it('returns null when neither source is configured', () => {
      expect(preferMailConfiguration(null)).toBeNull()
      expect(preferMailConfiguration()).toBeNull()
   })
})

describe('assembleMailConfiguration', () => {
   it('accepts explicit fields and a plaintext password', () => {
      expect(
         assembleMailConfiguration(
            { host: 'smtp.shop.ir', port: 587, secure: true },
            'mailer@shop.ir',
            'typed-secret',
            'database'
         )
      ).toEqual({
         user: 'mailer@shop.ir',
         pass: 'typed-secret',
         host: 'smtp.shop.ir',
         port: 587,
         secure: true,
         rejectUnauthorized: true,
         source: 'database',
      })
   })

   it('adds the configured TLS cipher when one is set', () => {
      process.env.MAIL_SMTP_TLS_CIPHER = 'TLS_AES_256_GCM_SHA384'

      expect(
         assembleMailConfiguration(
            { service: 'Gmail', host: null, port: null, secure: true },
            'mailer@shop.ir',
            'typed-secret',
            'environment'
         )
      ).toMatchObject({
         service: 'Gmail',
         cipher: 'TLS_AES_256_GCM_SHA384',
         source: 'environment',
      })
   })

   it('requires an endpoint, a user and a password', () => {
      const fields = { host: 'smtp.shop.ir', secure: true }

      expect(
         assembleMailConfiguration(
            { secure: true },
            'mailer@shop.ir',
            'x',
            'database'
         )
      ).toBeNull()
      expect(
         assembleMailConfiguration(fields, ' '.repeat(3), 'x', 'database')
      ).toBeNull()
      expect(
         assembleMailConfiguration(fields, 'a@b.co', '', 'database')
      ).toBeNull()
   })
})

describe('loadMailConfiguration', () => {
   it('reads the stored row and prefers it', async () => {
      await expect(
         loadMailConfiguration(() => Promise.resolve(storedRow()))
      ).resolves.toMatchObject({ source: 'database' })
   })

   it('falls back to the environment when the read fails', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* logged; the environment fallback still applies */
      })
      process.env.MAIL_SMTP_USER = 'env@shop.ir'
      process.env.MAIL_SMTP_PASS = 'env-secret'
      process.env.MAIL_SMTP_HOST = 'smtp.env.ir'

      await expect(
         loadMailConfiguration(() => Promise.reject(new Error('P2021')))
      ).resolves.toMatchObject({ source: 'environment' })
      expect(errorSpy).toHaveBeenCalled()
   })

   it('exposes the singleton id used everywhere', () => {
      expect(MAIL_SETTING_ID).toBe('default')
      expect(MAIL_SECRET_PURPOSE).toMatchObject({
         table: 'MailSetting',
         idColumn: 'id',
         id: 'default',
         column: 'passwordEncrypted',
      })
   })
})
