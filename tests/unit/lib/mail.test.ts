import {
   deliverTestMail,
   resolveMailConfiguration,
   sendMail,
   sendTestMail,
} from '@/lib/mail'
import { MAIL_SECRET_PURPOSE } from '@/lib/mail-settings'
import { encryptSettingSecret } from '@/lib/settings-crypto'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const KEY_BASE64 = Buffer.alloc(32, 7).toString('base64')

const sendMailSpy = vi.hoisted(() =>
   vi.fn().mockResolvedValue({ response: '250 OK', rejected: [] })
)
const createTransportSpy = vi.hoisted(() =>
   vi.fn(() => ({ sendMail: sendMailSpy }))
)

vi.mock('nodemailer', () => ({
   default: { createTransport: createTransportSpy },
}))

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

const ENVIRONMENT = {
   user: 'env@shop.ir',
   pass: 'env-secret',
   host: 'smtp.env.ir',
   secure: true,
   rejectUnauthorized: true,
   source: 'environment' as const,
}

const DATABASE = {
   user: 'db@shop.ir',
   pass: 'db-secret',
   service: 'Gmail',
   secure: true,
   rejectUnauthorized: true,
   source: 'database' as const,
}

beforeEach(() => {
   process.env.APP_SETTINGS_ENCRYPTION_KEY = KEY_BASE64
   sendMailSpy.mockResolvedValue({ response: '250 OK', rejected: [] })
})

afterEach(() => {
   delete process.env.APP_SETTINGS_ENCRYPTION_KEY

   for (const key of MAIL_ENV_KEYS) Reflect.deleteProperty(process.env, key)
})

function storedRow() {
   return {
      service: 'Gmail',
      host: null,
      port: null,
      secure: true,
      user: 'db@shop.ir',
      passwordEncrypted: encryptSettingSecret('db-secret', MAIL_SECRET_PURPOSE),
   }
}

function silence() {
   return vi.spyOn(console, 'error').mockImplementation(() => {
      /* failures are asserted on the returned result */
   })
}

describe('resolveMailConfiguration', () => {
   it('prefers the stored row over the environment', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue(storedRow())
      process.env.MAIL_SMTP_USER = 'env@shop.ir'
      process.env.MAIL_SMTP_PASS = 'env-secret'
      process.env.MAIL_SMTP_HOST = 'smtp.env.ir'

      await expect(resolveMailConfiguration()).resolves.toMatchObject({
         source: 'database',
         user: 'db@shop.ir',
      })
      expect(prismaMock.mailSetting.findUnique).toHaveBeenCalledWith(
         expect.objectContaining({ where: { id: 'default' } })
      )
   })

   it('falls back to the environment while the table is unreadable', async () => {
      const errorSpy = silence()
      prismaMock.mailSetting.findUnique.mockRejectedValue(
         Object.assign(new Error('relation does not exist'), { code: 'P2021' })
      )
      process.env.MAIL_SMTP_USER = 'env@shop.ir'
      process.env.MAIL_SMTP_PASS = 'env-secret'
      process.env.MAIL_SMTP_HOST = 'smtp.env.ir'

      await expect(resolveMailConfiguration()).resolves.toMatchObject(
         ENVIRONMENT
      )
      expect(errorSpy).toHaveBeenCalled()
   })

   it('is null when nothing is configured', async () => {
      await expect(resolveMailConfiguration()).resolves.toBeNull()
   })
})

describe('sendMail', () => {
   it('refuses to send without a configured account', async () => {
      await expect(
         sendMail({ name: 'Shop', to: 'a@b.co', subject: 'Hi', html: '<p/>' })
      ).rejects.toThrow('MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED')
      expect(createTransportSpy).not.toHaveBeenCalled()
   })

   it('builds one hardened transport and sends through it', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue(storedRow())

      await sendMail({
         name: 'Shop',
         to: 'a@b.co',
         subject: 'Code',
         html: '<b>1</b>',
      })

      expect(createTransportSpy).toHaveBeenCalledWith({
         service: 'Gmail',
         secure: true,
         requireTLS: true,
         auth: { user: 'db@shop.ir', pass: 'db-secret' },
         tls: { rejectUnauthorized: true },
         connectionTimeout: 10_000,
         greetingTimeout: 10_000,
         socketTimeout: 20_000,
      })
      expect(sendMailSpy).toHaveBeenCalledWith(
         expect.objectContaining({
            from: { name: 'Shop', address: 'db@shop.ir' },
            to: 'a@b.co',
         })
      )
   })

   it('passes host, port, cipher and a relaxed TLS policy through', async () => {
      process.env.MAIL_SMTP_USER = 'env@shop.ir'
      process.env.MAIL_SMTP_PASS = 'env-secret'
      process.env.MAIL_SMTP_HOST = 'smtp.env.ir'
      process.env.MAIL_SMTP_PORT = '465'
      process.env.MAIL_SMTP_SECURE = 'false'
      process.env.MAIL_SMTP_TLS_REJECT_UNAUTHORIZED = 'false'
      process.env.MAIL_SMTP_TLS_CIPHER = 'TLS_AES_256_GCM_SHA384'

      await sendMail({ name: 'Shop', to: 'a@b.co', subject: 'S', html: '<p/>' })

      expect(createTransportSpy).toHaveBeenCalledWith(
         expect.objectContaining({
            host: 'smtp.env.ir',
            port: 465,
            secure: false,
            tls: {
               rejectUnauthorized: false,
               ciphers: 'TLS_AES_256_GCM_SHA384',
            },
         })
      )
   })
})

describe('deliverTestMail', () => {
   const input = {
      configuration: DATABASE,
      from: 'Shop',
      to: 'owner@shop.ir',
      subject: 'Test',
      html: '<p>Test</p>',
   }

   it('reports the real delivery and the SMTP response code', async () => {
      await expect(deliverTestMail(input)).resolves.toEqual({
         ok: true,
         source: 'database',
         error: null,
         responseCode: 250,
      })
   })

   it.each([
      ['EAUTH', 'SMTP_AUTH_FAILED'],
      ['EDNS', 'SMTP_HOST_NOT_FOUND'],
      ['ENOTFOUND', 'SMTP_HOST_NOT_FOUND'],
      ['ETIMEDOUT', 'SMTP_CONNECTION_FAILED'],
      ['ECONNECTION', 'SMTP_CONNECTION_FAILED'],
      ['ESOCKET', 'SMTP_CONNECTION_FAILED'],
      ['ETLS', 'SMTP_TLS_FAILED'],
      ['EUNKNOWN', 'SMTP_SEND_FAILED'],
   ])('maps %s to %s', async (code, expected) => {
      const errorSpy = silence()
      sendMailSpy.mockRejectedValueOnce(
         Object.assign(new Error('smtp'), { code })
      )

      await expect(deliverTestMail(input)).resolves.toEqual({
         ok: false,
         source: 'database',
         error: expected,
         responseCode: null,
      })
      expect(errorSpy).toHaveBeenCalledWith('[MAIL_TEST_DELIVERY]', expected)
   })

   it('maps a missing-credentials error and a naked throw', async () => {
      silence()
      sendMailSpy.mockRejectedValueOnce(
         new Error('MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED')
      )
      await expect(deliverTestMail(input)).resolves.toMatchObject({
         error: 'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED',
      })

      sendMailSpy.mockRejectedValueOnce('not-an-error')
      await expect(deliverTestMail(input)).resolves.toMatchObject({
         error: 'SMTP_SEND_FAILED',
      })
   })

   it('treats a rejected recipient as a failure', async () => {
      sendMailSpy.mockResolvedValueOnce({
         response: '550 rejected',
         rejected: ['owner@shop.ir'],
      })

      await expect(deliverTestMail(input)).resolves.toEqual({
         ok: false,
         source: 'database',
         error: 'SMTP_RECIPIENT_REJECTED',
         responseCode: 550,
      })
   })

   it('reports no response code when the server supplies none', async () => {
      sendMailSpy.mockResolvedValueOnce({ response: undefined, rejected: [] })

      await expect(deliverTestMail(input)).resolves.toMatchObject({
         ok: true,
         responseCode: null,
      })

      sendMailSpy.mockResolvedValueOnce({ response: 'oops', rejected: [] })

      await expect(deliverTestMail(input)).resolves.toMatchObject({
         responseCode: null,
      })
   })

   it('reports a server response that carries no code even when rejecting', async () => {
      sendMailSpy.mockResolvedValueOnce({ rejected: ['owner@shop.ir'] })

      await expect(deliverTestMail(input)).resolves.toMatchObject({
         ok: false,
         responseCode: null,
      })
   })
})

describe('sendTestMail', () => {
   it('uses the effective configuration', async () => {
      process.env.MAIL_SMTP_USER = 'env@shop.ir'
      process.env.MAIL_SMTP_PASS = 'env-secret'
      process.env.MAIL_SMTP_HOST = 'smtp.env.ir'

      await expect(
         sendTestMail({
            name: 'Shop',
            to: 'owner@shop.ir',
            subject: 'Test',
            html: '<p/>',
         })
      ).resolves.toMatchObject({ ok: true, source: 'environment' })
   })

   it('answers "not configured" without touching SMTP', async () => {
      await expect(
         sendTestMail({
            name: 'Shop',
            to: 'owner@shop.ir',
            subject: 'Test',
            html: '<p/>',
         })
      ).resolves.toEqual({
         ok: false,
         source: null,
         error: 'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED',
         responseCode: null,
      })
      expect(createTransportSpy).not.toHaveBeenCalled()
   })
})
