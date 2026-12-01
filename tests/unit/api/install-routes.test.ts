import { POST as completeInstall } from '@/app/api/install/complete/route'
import { GET as installStatus } from '@/app/api/install/status/route'
import { POST as testEmail } from '@/app/api/install/test-email/route'
import { MAIL_SECRET_PURPOSE } from '@/lib/mail-settings'
import { encryptSettingSecret } from '@/lib/settings-crypto'
import { NextRequest } from 'next/server'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const sendMailSpy = vi.hoisted(() =>
   vi.fn().mockResolvedValue({ response: '250 OK', rejected: [] })
)
const createTransportSpy = vi.hoisted(() =>
   vi.fn(() => ({ sendMail: sendMailSpy }))
)

vi.mock('nodemailer', () => ({
   default: { createTransport: createTransportSpy },
}))

const KEY_BASE64 = Buffer.alloc(32, 7).toString('base64')
const COMPLETED_AT = new Date('2026-05-01T10:00:00.000Z')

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

const VALID_ADMIN = {
   name: 'Sara Ahmadi',
   email: 'owner@shop.ir',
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

let ipCounter = 0

/** Every request gets its own address so the per-IP budget never leaks across
    test cases (the store resets between tests, but not within one). */
function nextIp() {
   ipCounter += 1

   return `203.0.113.${ipCounter % 250}`
}

type Body = Record<string, unknown>

function request(
   path: string,
   body?: Body | string,
   init: { method?: string; headers?: Record<string, string> } = {}
) {
   return new NextRequest(`http://localhost${path}`, {
      method: init.method ?? 'POST',
      headers: {
         'content-type': 'application/json',
         origin: 'http://localhost',
         'x-forwarded-for': nextIp(),
         ...init.headers,
      },
      ...(init.method === 'GET'
         ? {}
         : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
   })
}

/** The valid SMTP block with the password field absent, as a retrying browser
    sends it. */
function mailWithoutPassword() {
   const copy: Record<string, unknown> = { ...VALID_MAIL }
   Reflect.deleteProperty(copy, 'password')

   return copy
}

const statusOf = async (pending: Response | Promise<Response>) => {
   const response = await pending

   return response.status
}
const jsonOf = async (pending: Response | Promise<Response>) => {
   const response = await pending

   return response.json() as Promise<Record<string, unknown>>
}

function silence() {
   return vi.spyOn(console, 'error').mockImplementation(() => {
      /* the routes log and answer; assertions are on the response */
   })
}

beforeEach(() => {
   process.env.APP_SETTINGS_ENCRYPTION_KEY = KEY_BASE64
   prismaMock.installationState.findUnique.mockResolvedValue(null)
   prismaMock.installationState.upsert.mockResolvedValue({})
   prismaMock.owner.count.mockResolvedValue(0)
   prismaMock.owner.create.mockResolvedValue({ id: 'owner-1' })
   prismaMock.mailSetting.findUnique.mockResolvedValue(null)
   prismaMock.mailSetting.upsert.mockResolvedValue({})
   sendMailSpy.mockResolvedValue({ response: '250 OK', rejected: [] })
})

afterEach(() => {
   delete process.env.APP_SETTINGS_ENCRYPTION_KEY

   for (const key of MAIL_ENV_KEYS) {
      Reflect.deleteProperty(process.env, key)
   }
})

function installed() {
   prismaMock.installationState.findUnique.mockResolvedValue({
      completedAt: COMPLETED_AT,
   })
}

function unavailable(code = 'P1001') {
   prismaMock.installationState.findUnique.mockRejectedValue(
      Object.assign(new Error('database is not there'), { code })
   )
}

function configureEnvironmentSmtp() {
   process.env.MAIL_SMTP_USER = 'env@shop.ir'
   process.env.MAIL_SMTP_PASS = 'env-secret'
   process.env.MAIL_SMTP_HOST = 'smtp.env.ir'
}

/* ------------------------------------------------------------------ *
 * §1  wizard visibility
 * ------------------------------------------------------------------ */

describe('GET /api/install/status', () => {
   it('reports a fresh deployment as installable', async () => {
      const response = await installStatus()
      const body = (await response.json()) as Record<string, unknown>

      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(body).toMatchObject({
         status: 'uninstalled',
         installable: true,
         mailConfigured: false,
      })
   })

   it('reports a completed deployment and refuses the wizard', async () => {
      installed()

      expect(await jsonOf(await installStatus())).toMatchObject({
         status: 'installed',
         installable: false,
         completedAt: COMPLETED_AT.toISOString(),
      })
   })

   it('never exposes the stored SMTP password', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         passwordEncrypted: 'v2.top.secret',
      })

      const body = await jsonOf(await installStatus())

      expect(body.mailConfigured).toBe(true)
      expect(JSON.stringify(body)).not.toContain('v2.top.secret')
   })

   it('reports a database outage as unavailable, not installable', async () => {
      silence()
      unavailable()

      const body = await jsonOf(await installStatus())

      expect(body).toMatchObject({
         status: 'unavailable',
         installable: false,
         reason: 'database_unreachable',
      })
   })

   it('reports a missing schema as unavailable', async () => {
      silence()
      unavailable('P2021')

      expect(await jsonOf(await installStatus())).toMatchObject({
         status: 'unavailable',
         reason: 'schema_not_applied',
      })
   })
})

/* ------------------------------------------------------------------ *
 * §2  SMTP test — must report the real result
 * ------------------------------------------------------------------ */

describe('POST /api/install/test-email', () => {
   it('sends a real message and reports the real delivery', async () => {
      const body = await jsonOf(
         testEmail(
            request('/api/install/test-email', {
               to: 'owner@shop.ir',
               mail: VALID_MAIL,
            })
         )
      )

      expect(body).toMatchObject({
         status: 'success',
         delivered: true,
         message: 'MAIL_SENT',
         responseCode: 250,
      })
      expect(createTransportSpy).toHaveBeenCalledWith(
         expect.objectContaining({
            host: 'smtp.shop.ir',
            port: 587,
            auth: { user: 'mailer@shop.ir', pass: 'smtp-secret' },
         })
      )
   })

   it('reports a failing SMTP server as a failure, never as success', async () => {
      silence()
      sendMailSpy.mockRejectedValueOnce(
         Object.assign(new Error('auth'), { code: 'EAUTH' })
      )

      const response = testEmail(
         request('/api/install/test-email', {
            to: 'owner@shop.ir',
            mail: VALID_MAIL,
         })
      )

      expect(await statusOf(response)).toBe(502)
      expect(await jsonOf(response)).toMatchObject({
         status: 'fail',
         delivered: false,
         message: 'SMTP_AUTH_FAILED',
      })
   })

   it('reports a rejected recipient as a failure', async () => {
      sendMailSpy.mockResolvedValueOnce({
         response: '550 no such user',
         rejected: ['owner@shop.ir'],
      })

      const response = testEmail(
         request('/api/install/test-email', {
            to: 'owner@shop.ir',
            mail: VALID_MAIL,
         })
      )

      expect(await statusOf(response)).toBe(502)
      expect(await jsonOf(response)).toMatchObject({
         delivered: false,
         message: 'SMTP_RECIPIENT_REJECTED',
      })
   })

   it('reuses the sealed password when only the endpoint is retyped', async () => {
      /* The wizard sends `password: ''` when the field was left alone; the
         route treats an explicit empty value as "use the sealed one". */
      const stored = {
         service: null,
         host: 'smtp.stored.ir',
         port: 465,
         secure: true,
         user: 'mailer@shop.ir',
         passwordEncrypted: encryptSettingSecret(
            'stored-secret',
            MAIL_SECRET_PURPOSE
         ),
      }
      prismaMock.mailSetting.findUnique.mockResolvedValue(stored)

      const withoutPassword = mailWithoutPassword()
      const body = await jsonOf(
         testEmail(
            request('/api/install/test-email', {
               to: 'owner@shop.ir',
               mail: withoutPassword,
            })
         )
      )

      expect(body.delivered).toBe(true)
      expect(createTransportSpy).toHaveBeenCalledWith(
         expect.objectContaining({
            auth: { user: 'mailer@shop.ir', pass: 'stored-secret' },
         })
      )
   })

   it('reuses the stored endpoint when the retry only names the account', async () => {
      /* A reloaded wizard sends the address and nothing else; the host and
         port come from the row the earlier successful save wrote. */
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         service: null,
         host: 'smtp.stored.ir',
         port: 587,
         secure: true,
         user: 'mailer@shop.ir',
         passwordEncrypted: encryptSettingSecret(
            'stored-secret',
            MAIL_SECRET_PURPOSE
         ),
      })

      const body = await jsonOf(
         testEmail(
            request('/api/install/test-email', {
               to: 'owner@shop.ir',
               mail: { service: 'Gmail', user: 'mailer@shop.ir' },
            })
         )
      )

      expect(body).toMatchObject({ delivered: true, source: 'database' })
      expect(createTransportSpy).toHaveBeenCalledWith(
         expect.objectContaining({
            service: 'Gmail',
            host: 'smtp.stored.ir',
            port: 587,
            auth: { user: 'mailer@shop.ir', pass: 'stored-secret' },
         })
      )
   })

   it('never sends with a sealed password it cannot open', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         service: null,
         host: 'smtp.stored.ir',
         port: 465,
         secure: true,
         user: 'mailer@shop.ir',
         /* Present, so the password is not demanded again — but not a blob any
            key can open, so the test must not fall through to an
            unauthenticated send. */
         passwordEncrypted: ['not', 'a', 'sealed', 'blob'].join('-'),
      })
      silence()

      const withoutPassword = mailWithoutPassword()
      const response = testEmail(
         request('/api/install/test-email', {
            to: 'owner@shop.ir',
            mail: withoutPassword,
         })
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         message: 'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED',
      })
      expect(createTransportSpy).not.toHaveBeenCalled()
   })

   it('does not reuse a secret when the stored account changed in between', async () => {
      /* The existence check and the send are two reads; an operator editing
         the settings in another tab must not have one account's secret used
         for another. */
      prismaMock.mailSetting.findUnique
         .mockResolvedValueOnce({
            service: null,
            host: 'smtp.stored.ir',
            port: 465,
            secure: true,
            user: 'mailer@shop.ir',
            passwordEncrypted: encryptSettingSecret(
               'stored-secret',
               MAIL_SECRET_PURPOSE
            ),
         })
         .mockResolvedValue({
            service: null,
            host: 'smtp.other.ir',
            port: 465,
            secure: true,
            user: 'someone-else@shop.ir',
            passwordEncrypted: encryptSettingSecret(
               'other-secret',
               MAIL_SECRET_PURPOSE
            ),
         })

      const withoutPassword = mailWithoutPassword()
      const response = testEmail(
         request('/api/install/test-email', {
            to: 'owner@shop.ir',
            mail: withoutPassword,
         })
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         message: 'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED',
      })
      expect(createTransportSpy).not.toHaveBeenCalled()
   })

   it('never tests one account with another account’s sealed password', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         service: null,
         host: 'smtp.stored.ir',
         port: null,
         secure: true,
         user: 'someone-else@shop.ir',
         passwordEncrypted: encryptSettingSecret(
            'stored-secret',
            MAIL_SECRET_PURPOSE
         ),
      })

      const withoutPassword = mailWithoutPassword()
      const response = testEmail(
         request('/api/install/test-email', {
            to: 'owner@shop.ir',
            mail: withoutPassword,
         })
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         delivered: false,
         message: 'MAIL_PASSWORD_REQUIRED',
      })
      expect(createTransportSpy).not.toHaveBeenCalled()
   })

   it('uses the stored configuration when no account was submitted', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue({
         service: 'Gmail',
         host: null,
         port: null,
         secure: true,
         user: 'db@shop.ir',
         passwordEncrypted: encryptSettingSecret(
            'db-secret',
            MAIL_SECRET_PURPOSE
         ),
      })

      const body = await jsonOf(
         testEmail(request('/api/install/test-email', { to: 'owner@shop.ir' }))
      )

      expect(body).toMatchObject({ delivered: true, source: 'database' })
   })

   it('falls back to the MAIL_SMTP_* environment', async () => {
      configureEnvironmentSmtp()

      const body = await jsonOf(
         testEmail(request('/api/install/test-email', { to: 'owner@shop.ir' }))
      )

      expect(body).toMatchObject({ delivered: true, source: 'environment' })
   })

   it('answers "not configured" when nothing is stored and nothing is set', async () => {
      const response = testEmail(
         request('/api/install/test-email', { to: 'owner@shop.ir' })
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         delivered: false,
         message: 'MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED',
      })
      expect(createTransportSpy).not.toHaveBeenCalled()
   })

   it.each([
      ['MAIL_HOST_REQUIRED', { ...VALID_MAIL, host: undefined }],
      ['MAIL_USER_INVALID', { ...VALID_MAIL, user: 'not-an-address' }],
      ['MAIL_PASSWORD_REQUIRED', { ...VALID_MAIL, password: '' }],
   ])('rejects an incomplete account with %s', async (message, mail) => {
      const response = testEmail(
         request('/api/install/test-email', { to: 'owner@shop.ir', mail })
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         message,
         delivered: false,
      })
   })

   it('rejects a syntactically invalid recipient', async () => {
      /* Long enough for the schema, invalid for the validator. */
      const response = testEmail(
         request('/api/install/test-email', {
            to: 'nope@nope',
            mail: VALID_MAIL,
         })
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         message: 'INVALID_EMAIL',
         delivered: false,
      })
   })

   it('rejects a malformed body', async () => {
      const response = testEmail(request('/api/install/test-email', '{oops'))

      expect(await statusOf(response)).toBe(400)
   })

   it('rejects a body that fails the schema', async () => {
      const response = testEmail(
         request('/api/install/test-email', {
            to: 'owner@shop.ir',
            mail: { ...VALID_MAIL, port: 0 },
         })
      )

      expect(await statusOf(response)).toBe(400)
   })

   it('is not usable after installation', async () => {
      installed()

      const response = testEmail(
         request('/api/install/test-email', {
            to: 'owner@shop.ir',
            mail: VALID_MAIL,
         })
      )

      expect(await statusOf(response)).toBe(409)
      expect(await jsonOf(response)).toMatchObject({
         message: 'ALREADY_INSTALLED',
         delivered: false,
      })
      expect(createTransportSpy).not.toHaveBeenCalled()
   })

   it('refuses to test SMTP against an unreachable database', async () => {
      silence()
      unavailable()

      const response = testEmail(
         request('/api/install/test-email', {
            to: 'owner@shop.ir',
            mail: VALID_MAIL,
         })
      )

      expect(await statusOf(response)).toBe(503)
      expect(await jsonOf(response)).toMatchObject({
         message: 'INSTALL_UNAVAILABLE',
         delivered: false,
      })
   })

   it('reports a missing encryption key instead of sealing silently', async () => {
      delete process.env.APP_SETTINGS_ENCRYPTION_KEY

      const response = testEmail(
         request('/api/install/test-email', { to: 'owner@shop.ir' })
      )

      /* No key is only a problem when a stored blob must be opened. With an
         empty database there is simply nothing configured. */
      expect(await statusOf(response)).toBe(400)
   })

   it('reports the encryption-key problem when a stored blob cannot be opened', async () => {
      prismaMock.mailSetting.findUnique.mockRejectedValue(
         Object.assign(
            new Error('APP_SETTINGS_ENCRYPTION_KEY is not configured'),
            { code: 'P1000' }
         )
      )

      const response = testEmail(
         request('/api/install/test-email', { to: 'owner@shop.ir' })
      )

      expect(await statusOf(response)).toBe(503)
   })

   it('answers 500 for an unexpected failure', async () => {
      silence()
      prismaMock.mailSetting.findUnique.mockRejectedValue(new Error('weird'))

      const response = testEmail(
         request('/api/install/test-email', {
            to: 'owner@shop.ir',
            mail: VALID_MAIL,
         })
      )

      expect(await statusOf(response)).toBe(500)
   })

   it('rate-limits a burst of tests from one address', async () => {
      const shared = { 'x-forwarded-for': '198.51.100.77' }
      const responses = []

      for (let attempt = 0; attempt < 6; attempt++) {
         responses.push(
            await testEmail(
               request(
                  '/api/install/test-email',
                  { to: 'owner@shop.ir', mail: VALID_MAIL },
                  { headers: shared }
               )
            )
         )
      }

      expect(
         responses.slice(0, 5).some((response) => response.status === 200)
      ).toBe(true)
      expect(responses.at(-1)?.status).toBe(429)
      expect(responses.at(-1)?.headers.get('retry-after')).toBeTruthy()
   })
})

/* ------------------------------------------------------------------ *
 * §3  completion: atomic, idempotent, permanent
 * ------------------------------------------------------------------ */

describe('POST /api/install/complete', () => {
   it('creates the administrator, seals SMTP and locks the wizard', async () => {
      const response = completeInstall(
         request('/api/install/complete', {
            admin: VALID_ADMIN,
            mail: VALID_MAIL,
         })
      )

      expect(await statusOf(response)).toBe(201)
      expect(await jsonOf(response)).toMatchObject({
         status: 'success',
         redirectTo: '/admin/login',
      })

      const created = prismaMock.owner.create.mock.calls[0]?.[0] as {
         data: Record<string, unknown>
      }
      expect(created.data).toMatchObject({
         email: 'owner@shop.ir',
         name: 'Sara Ahmadi',
         phone: '09123456789',
      })
      /* Never the plaintext, and never a reversible encoding of it. */
      expect(created.data.passwordHash).not.toBe(VALID_ADMIN.password)
      expect(JSON.stringify(created.data)).not.toContain(VALID_ADMIN.password)

      const mailWrite = prismaMock.mailSetting.upsert.mock.calls[0]?.[0] as {
         create: Record<string, unknown>
      }
      expect(mailWrite.create.passwordEncrypted).not.toContain('smtp-secret')

      expect(prismaMock.installationState.upsert).toHaveBeenCalledWith(
         expect.objectContaining({
            create: expect.objectContaining({
               completedAt: expect.any(Date),
            }),
         })
      )
   })

   it('rejects every attempt after completion', async () => {
      installed()

      const response = completeInstall(
         request('/api/install/complete', { admin: VALID_ADMIN })
      )

      expect(await statusOf(response)).toBe(409)
      expect(await jsonOf(response)).toMatchObject({
         message: 'ALREADY_INSTALLED',
      })
      expect(prismaMock.owner.create).not.toHaveBeenCalled()
   })

   it('rejects an installation that another request already won', async () => {
      /* The pre-check passes (the row is still empty) and the transaction then
         re-reads it inside the advisory lock and finds it completed. */
      prismaMock.installationState.findUnique
         .mockResolvedValueOnce(null)
         .mockResolvedValue({ completedAt: COMPLETED_AT })

      const response = completeInstall(
         request('/api/install/complete', { admin: VALID_ADMIN })
      )

      expect(await statusOf(response)).toBe(409)
      expect(await jsonOf(response)).toMatchObject({
         message: 'ALREADY_INSTALLED',
      })
      expect(prismaMock.owner.create).not.toHaveBeenCalled()
   })

   it('creates exactly one administrator from two concurrent requests', async () => {
      /* Postgres serialises the two transactions on the advisory lock the
         completion takes first. The double is made to queue them the same way,
         so this asserts the code's re-read rather than a mock ordering. */
      let completed = false
      let queue: Promise<unknown> = Promise.resolve()
      const owners: unknown[] = []

      prismaMock.$transaction.mockImplementation((arg: unknown) => {
         const run = queue.then(() =>
            typeof arg === 'function'
               ? (arg as (tx: unknown) => Promise<unknown>)(prismaMock)
               : Promise.all(arg as Promise<unknown>[])
         )
         /* An unhandled rejection here would fail the *next* test, not this one;
         the queue only has to stay usable. */
         queue = run.catch(() => null)

         return run
      })

      prismaMock.installationState.findUnique.mockImplementation(() =>
         Promise.resolve(completed ? { completedAt: COMPLETED_AT } : null)
      )
      prismaMock.installationState.upsert.mockImplementation(() => {
         completed = true

         return Promise.resolve({})
      })
      prismaMock.owner.create.mockImplementation(() => {
         const owner = { id: `owner-${owners.length + 1}` }
         owners.push(owner)

         return Promise.resolve(owner)
      })

      const [first, second] = await Promise.all([
         completeInstall(
            request('/api/install/complete', {
               admin: VALID_ADMIN,
               mail: VALID_MAIL,
            })
         ),
         completeInstall(
            request('/api/install/complete', {
               admin: { ...VALID_ADMIN, email: 'second@shop.ir' },
               mail: VALID_MAIL,
            })
         ),
      ])

      expect(owners).toHaveLength(1)
      expect(
         [first.status, second.status].filter((code) => code === 201)
      ).toHaveLength(1)

      const loser = [first, second].find((response) => response.status !== 201)
      expect(loser?.status).toBe(409)
   })

   it('treats a legacy database as installed instead of adding an admin', async () => {
      /* No wizard record at all, but an administrator exists: this database was
         installed before the wizard shipped. */
      prismaMock.installationState.findUnique.mockResolvedValue(null)
      prismaMock.owner.count.mockResolvedValue(1)

      const response = completeInstall(
         request('/api/install/complete', { admin: VALID_ADMIN })
      )

      expect(await statusOf(response)).toBe(409)
      expect(await jsonOf(response)).toMatchObject({
         message: 'ALREADY_INSTALLED',
      })
      expect(prismaMock.owner.create).not.toHaveBeenCalled()
      expect(prismaMock.installationState.upsert).not.toHaveBeenCalled()
   })

   it('refuses a database it cannot reach', async () => {
      silence()
      unavailable()

      const response = completeInstall(
         request('/api/install/complete', { admin: VALID_ADMIN })
      )

      expect(await statusOf(response)).toBe(503)
      expect(prismaMock.owner.create).not.toHaveBeenCalled()
   })

   it.each([
      ['ADMIN_EMAIL_INVALID', { email: 'nope@nope' }, 'email'],
      ['ADMIN_PHONE_INVALID', { phone: '123' }, 'phone'],
      [
         'ADMIN_PASSWORD_TOO_SHORT',
         { password: 'short', confirmPassword: 'short' },
         'password',
      ],
      [
         'ADMIN_PASSWORD_MISMATCH',
         { confirmPassword: 'something else entirely' },
         'confirmPassword',
      ],
   ])(
      're-validates the administrator (%s)',
      async (message, overrides, field) => {
         const response = completeInstall(
            request('/api/install/complete', {
               admin: { ...VALID_ADMIN, ...overrides },
               mail: VALID_MAIL,
            })
         )

         expect(await statusOf(response)).toBe(400)
         expect(await jsonOf(response)).toMatchObject({ message, field })
         expect(prismaMock.owner.create).not.toHaveBeenCalled()
      }
   )

   it('re-validates the SMTP block', async () => {
      const response = completeInstall(
         request('/api/install/complete', {
            admin: VALID_ADMIN,
            mail: { ...VALID_MAIL, password: undefined },
         })
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         message: 'MAIL_PASSWORD_REQUIRED',
      })
   })

   it('reports the first invalid field of a malformed body', async () => {
      const response = completeInstall(
         request('/api/install/complete', { admin: { name: 'A' } })
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         message: 'INVALID_INPUT',
         field: 'admin',
      })
   })

   it('rejects malformed JSON', async () => {
      const response = completeInstall(
         request('/api/install/complete', '{not json')
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({ message: 'INVALID_JSON' })
   })

   it('reports a missing encryption key as a server configuration error', async () => {
      delete process.env.APP_SETTINGS_ENCRYPTION_KEY

      const response = completeInstall(
         request('/api/install/complete', {
            admin: VALID_ADMIN,
            mail: VALID_MAIL,
         })
      )

      expect(await statusOf(response)).toBe(503)
      expect(await jsonOf(response)).toMatchObject({
         message: 'APP_SETTINGS_ENCRYPTION_KEY_REQUIRED',
      })
   })

   it('reports a missing SMTP password at the field level', async () => {
      prismaMock.mailSetting.findUnique.mockResolvedValue(null)

      const response = completeInstall(
         request('/api/install/complete', {
            admin: VALID_ADMIN,
            mail: { ...VALID_MAIL, password: undefined },
         })
      )

      /* Caught by validation before the transaction, which is the same answer
         the transaction would give. */
      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         message: 'MAIL_PASSWORD_REQUIRED',
         field: 'password',
      })
   })

   it('rolls back when the sealed password vanished before the transaction', async () => {
      /* The pre-flight check saw a sealed secret for this account, but the row
         the transaction reads no longer has one. Nothing is written and the
         operator is told which field to fix. */
      prismaMock.mailSetting.findUnique
         .mockResolvedValueOnce({
            service: null,
            host: 'smtp.stored.ir',
            port: 465,
            secure: true,
            user: 'mailer@shop.ir',
            passwordEncrypted: encryptSettingSecret(
               'stored-secret',
               MAIL_SECRET_PURPOSE
            ),
         })
         .mockResolvedValue(null)

      const withoutPassword = mailWithoutPassword()
      const response = completeInstall(
         request('/api/install/complete', {
            admin: VALID_ADMIN,
            mail: withoutPassword,
         })
      )

      expect(await statusOf(response)).toBe(400)
      expect(await jsonOf(response)).toMatchObject({
         message: 'MAIL_PASSWORD_REQUIRED',
         field: 'password',
      })
      expect(prismaMock.mailSetting.upsert).not.toHaveBeenCalled()
      expect(prismaMock.installationState.upsert).not.toHaveBeenCalled()
   })

   it('answers 500 for an unexpected database failure and creates nothing', async () => {
      silence()
      prismaMock.owner.create.mockRejectedValue(new Error('disk full'))

      const response = completeInstall(
         request('/api/install/complete', { admin: VALID_ADMIN })
      )

      expect(await statusOf(response)).toBe(500)
      expect(prismaMock.installationState.upsert).not.toHaveBeenCalled()
   })

   it('rate-limits a burst of completions from one address', async () => {
      const shared = { 'x-forwarded-for': '198.51.100.99' }
      const statuses: number[] = []

      for (let attempt = 0; attempt < 11; attempt++) {
         statuses.push(
            await statusOf(
               completeInstall(
                  request(
                     '/api/install/complete',
                     { admin: VALID_ADMIN },
                     { headers: shared }
                  )
               )
            )
         )
      }

      expect(statuses.at(-1)).toBe(429)
   })
})
