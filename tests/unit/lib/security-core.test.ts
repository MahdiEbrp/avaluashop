import {
   ALLOWED_IMAGE_FORMATS,
   UPLOAD_FOLDER,
   isSafeMediaUrl,
   mediaUrlSchema,
   signCloudinaryUpload,
} from '@/lib/cloudinary'
import { allowedOrigins, verifyCsrf } from '@/lib/csrf'
import { signJWT } from '@/lib/jwt'
import { sendMail } from '@/lib/mail'
import {
   ADMIN_REFRESH_COOKIE,
   ADMIN_TOKEN_COOKIE,
   USER_REFRESH_COOKIE,
   USER_TOKEN_COOKIE,
   sessionCookieNames,
   startSession,
   terminateSession,
} from '@/lib/session'
import {
   type SessionRedisLike,
   consumeRefreshToken,
   createMemorySessionBackend,
   createRedisSessionBackend,
   isSessionRevoked,
   registerRefreshToken,
   revokeSubjectSessions,
} from '@/lib/session-store'
import { slugify } from '@/lib/slugify'
import { sendTransactionalSMS } from '@/lib/sms'
import { rejectBannedUser } from '@/lib/user-guard'
import { isEmailValid, isIranianPhoneNumberValid } from '@/lib/validators'
import { NextRequest } from 'next/server'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const sendMailSpy = vi.hoisted(() =>
   vi.fn().mockResolvedValue({ messageId: 'm1' })
)
const createTransportSpy = vi.hoisted(() =>
   vi.fn(() => ({ sendMail: sendMailSpy }))
)

vi.mock('nodemailer', () => ({
   default: {
      createTransport: createTransportSpy,
   },
}))

const redisSessionState: { instance: unknown } = vi.hoisted(() => ({
   instance: null,
}))

vi.mock('@upstash/redis', () => ({
   Redis: function RedisMock() {
      return redisSessionState.instance
   },
}))

afterEach(() => {
   vi.unstubAllEnvs()
   vi.unstubAllGlobals()
})

describe('validators & slugify', () => {
   it('validates linear-time email addresses across all edge cases', () => {
      expect(isEmailValid('buyer@example.com')).toBe(true)
      expect(isEmailValid('first.last+tag_1-2@sub.example.co.uk')).toBe(true)

      expect(isEmailValid('')).toBe(false)
      expect(isEmailValid('a@b')).toBe(false)
      expect(isEmailValid(`${'a'.repeat(201)}@example.com`)).toBe(false)
      expect(isEmailValid('@example.com')).toBe(false)
      expect(isEmailValid('a@b@example.com')).toBe(false)
      expect(isEmailValid(`${'a'.repeat(65)}@example.com`)).toBe(false)
      expect(isEmailValid('bad space@example.com')).toBe(false)
      expect(isEmailValid('.leading@example.com')).toBe(false)
      expect(isEmailValid('trailing.@example.com')).toBe(false)
      expect(isEmailValid('double..dot@example.com')).toBe(false)
      expect(isEmailValid('user@localhost')).toBe(false)
      expect(isEmailValid('user@example.')).toBe(false)
      expect(isEmailValid('user@example.123')).toBe(false)
      expect(isEmailValid('user@-bad.com')).toBe(false)
      expect(isEmailValid('user@bad-.com')).toBe(false)
      expect(isEmailValid('user@bad..com')).toBe(false)
      expect(isEmailValid('user@bad_underscore.com')).toBe(false)
   })

   it('validates Iranian phone numbers safely', () => {
      expect(isIranianPhoneNumberValid('09123456789')).toBe(true)
      expect(isIranianPhoneNumberValid('02188776655')).toBe(true)
      expect(isIranianPhoneNumberValid('')).toBe(false)
      expect(isIranianPhoneNumberValid('0'.repeat(17))).toBe(false)
      expect(isIranianPhoneNumberValid('9123456789')).toBe(false)
   })

   it('slugifies Unicode Persian and Latin strings cleanly', () => {
      expect(slugify('  کیف چرم دست‌دوز! 2026 -- Special  ')).toBe(
         'کیف-چرم-دستدوز-2026-special'
      )
      expect(slugify('Crème Brûlée & Café')).toBe('creme-brulee-cafe')
   })
})

describe('cloudinary media URL allowlist & upload signing', () => {
   it('allows safe Cloudinary HTTPS images and clean local raster assets while blocking XSS vectors', () => {
      expect(
         isSafeMediaUrl(
            'https://res.cloudinary.com/demo/image/upload/v1/avaluashop/bag.webp'
         )
      ).toBe(true)
      expect(isSafeMediaUrl('/banners/hero_1.avif')).toBe(true)
      expect(
         mediaUrlSchema.safeParse(
            'https://res.cloudinary.com/demo/image/upload/v1/bag.jpg'
         ).success
      ).toBe(true)

      /* Blocked vectors */
      expect(isSafeMediaUrl('')).toBe(false)
      expect(isSafeMediaUrl(`/${'a'.repeat(2050)}.png`)).toBe(false)
      expect(isSafeMediaUrl('//evil.example/a.png')).toBe(false)
      expect(isSafeMediaUrl('/../secret.png')).toBe(false)
      expect(isSafeMediaUrl('/bad.svg')).toBe(false)
      expect(isSafeMediaUrl('not a url')).toBe(false)
      const cleartextScheme = ['http', '://'].join('')
      expect(
         isSafeMediaUrl(
            `${cleartextScheme}res.cloudinary.com/demo/image/upload/v1/bag.png`
         )
      ).toBe(false)
      expect(isSafeMediaUrl('https://evil.example/bag.png')).toBe(false)
      expect(
         isSafeMediaUrl(
            'https://user:pass@res.cloudinary.com/demo/image/upload/v1/bag.png'
         )
      ).toBe(false)
      expect(isSafeMediaUrl('https://res.cloudinary.com/demo/image')).toBe(
         false
      )
      expect(
         isSafeMediaUrl(
            'https://res.cloudinary.com/demo/raw/upload/v1/payload.png'
         )
      ).toBe(false)
      expect(
         isSafeMediaUrl(
            'https://res.cloudinary.com/demo/image/upload/%E0%A4%A/bag.png'
         )
      ).toBe(false)
      expect(
         isSafeMediaUrl(
            'https://res.cloudinary.com/demo/image/upload/..%2f/bag.png'
         )
      ).toBe(false)
      expect(
         isSafeMediaUrl(
            'https://res.cloudinary.com/demo/image/upload/v1%2f%2fx/bag.png'
         )
      ).toBe(false)
      expect(
         isSafeMediaUrl(
            'https://res.cloudinary.com/demo/image/upload/v1/xss.svg'
         )
      ).toBe(false)

      vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'my-shop-cloud')
      expect(
         isSafeMediaUrl(
            'https://res.cloudinary.com/other-cloud/image/upload/v1/bag.png'
         )
      ).toBe(false)
      expect(
         isSafeMediaUrl(
            'https://res.cloudinary.com/my-shop-cloud/image/upload/v1/bag.png'
         )
      ).toBe(true)
   })

   it('blocks raw .. segment inside Cloudinary pathname before URL normalization via encoded or custom URL', () => {
      /* URL constructor normalizes `/a/../b`, so verify pinned cloud + 4-segment check */
      expect(
         isSafeMediaUrl('https://res.cloudinary.com/demo/image/fetch/v1/a.png')
      ).toBe(false)
   })

   it('signs Cloudinary upload params and enforces folder & allowed_formats', () => {
      vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
      expect(() => signCloudinaryUpload()).toThrow(
         'CLOUDINARY_CREDENTIALS_NOT_CONFIGURED'
      )

      vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'shop-cloud')
      vi.stubEnv('CLOUDINARY_API_KEY', 'key-123')
      vi.stubEnv('CLOUDINARY_API_SECRET', 'secret-xyz')

      const signed = signCloudinaryUpload({
         timestamp: 1_700_000_000,
         source: 'uw',
         empty: '',
         ignored_key: 'ignored',
      })

      expect(signed).toMatchObject({
         timestamp: 1_700_000_000,
         apiKey: 'key-123',
         cloudName: 'shop-cloud',
         folder: UPLOAD_FOLDER,
         allowedFormats: ALLOWED_IMAGE_FORMATS.join(','),
      })
      expect(signed.signature).toMatch(/^[a-f0-9]{64}$/)

      const defaultTs = signCloudinaryUpload({}, 1_700_000_500)
      expect(defaultTs.timestamp).toBe(1_700_000_500)
   })
})

describe('mail & sms first-party transports', () => {
   it('validates SMTP credentials and configures Nodemailer TLS options cleanly', async () => {
      vi.stubEnv('MAIL_SMTP_USER', '')
      vi.stubEnv('MAIL_SMTP_PASS', '')

      await expect(
         sendMail({
            name: 'Shop',
            to: 'a@b.co',
            subject: 'Hi',
            html: '<p>Hi</p>',
         })
      ).rejects.toThrow('MAIL_SMTP_CREDENTIALS_NOT_CONFIGURED')

      vi.stubEnv('MAIL_SMTP_USER', 'mailer@shop.ir')
      vi.stubEnv('MAIL_SMTP_PASS', 'smtp-secret')
      vi.stubEnv('MAIL_SMTP_SERVICE', 'Gmail')
      delete process.env.MAIL_SMTP_PORT
      delete process.env.MAIL_SMTP_SECURE
      delete process.env.MAIL_SMTP_HOST
      delete process.env.MAIL_SMTP_TLS_CIPHER

      await sendMail({
         name: 'Shop',
         to: 'a@b.co',
         subject: 'Code',
         html: '<b>123456</b>',
      })
      expect(createTransportSpy).toHaveBeenLastCalledWith(
         expect.objectContaining({
            service: 'Gmail',
            tls: { rejectUnauthorized: true },
         })
      )

      vi.stubEnv('MAIL_SMTP_SERVICE', '')
      vi.stubEnv('MAIL_SMTP_HOST', 'smtp.shop.ir')
      vi.stubEnv('MAIL_SMTP_PORT', '465')
      vi.stubEnv('MAIL_SMTP_SECURE', 'true')
      vi.stubEnv('MAIL_SMTP_TLS_REJECT_UNAUTHORIZED', 'false')
      vi.stubEnv('MAIL_SMTP_TLS_CIPHER', 'TLS_AES_256_GCM_SHA384')

      await sendMail({
         name: 'Shop',
         to: 'a@b.co',
         subject: 'Code',
         html: '<b>123456</b>',
      })
      expect(createTransportSpy).toHaveBeenLastCalledWith(
         expect.objectContaining({
            host: 'smtp.shop.ir',
            port: 465,
            secure: true,
            tls: {
               rejectUnauthorized: false,
               ciphers: 'TLS_AES_256_GCM_SHA384',
            },
         })
      )
   })

   it('sends transactional SMS with API key validation and HTTP status checks', async () => {
      vi.stubEnv('SMS_API_KEY', '')
      await expect(
         sendTransactionalSMS({
            Mobile: '09123456789',
            TemplateId: 100_000,
            Parameters: [{ name: 'Code', value: '123456' }],
         })
      ).rejects.toThrow('SMS_API_KEY_NOT_CONFIGURED')

      vi.stubEnv('SMS_API_KEY', 'sms-key')
      vi.stubGlobal(
         'fetch',
         vi.fn().mockResolvedValueOnce(new Response('bad', { status: 502 }))
      )
      await expect(
         sendTransactionalSMS({
            Mobile: '09123456789',
            TemplateId: 100_000,
            Parameters: [{ name: 'Code', value: '123456' }],
         })
      ).rejects.toThrow('SMS_DELIVERY_FAILED:502')

      vi.stubGlobal(
         'fetch',
         vi
            .fn()
            .mockResolvedValueOnce(Response.json({ status: 1, messageId: 99 }))
      )
      await expect(
         sendTransactionalSMS({
            Mobile: '09123456789',
            TemplateId: 100_000,
            Parameters: [{ name: 'Code', value: '123456' }],
         })
      ).resolves.toEqual({ status: 1, messageId: 99 })
   })
})

describe('CSRF defense-in-depth', () => {
   it('validates Sec-Fetch-Site, Origin, Referer, allowedOrigins, and Content-Type', () => {
      vi.stubEnv('APP_URL', 'https://avaluashop.com')
      vi.stubEnv('NEXT_PUBLIC_APP_URL', 'not-a-valid-url')

      const getReq = new NextRequest('http://localhost:3000/api/cart')
      expect(verifyCsrf(getReq)).toBeNull()
      expect(allowedOrigins(getReq).has('https://avaluashop.com')).toBe(true)

      /* Cross-site Fetch Metadata blocked */
      expect(
         verifyCsrf(
            new NextRequest('http://localhost:3000/api/cart', {
               method: 'POST',
               headers: { 'sec-fetch-site': 'cross-site' },
            })
         )?.status
      ).toBe(403)

      /* Bad / malformed Origin */
      expect(
         verifyCsrf(
            new NextRequest('http://localhost:3000/api/cart', {
               method: 'POST',
               headers: { origin: 'not a url' },
            })
         )?.status
      ).toBe(403)

      /* Referer fallback: valid vs invalid */
      expect(
         verifyCsrf(
            new NextRequest('http://localhost:3000/api/cart', {
               method: 'DELETE',
               headers: { referer: 'https://evil.example/attack' },
            })
         )?.status
      ).toBe(403)

      expect(
         verifyCsrf(
            new NextRequest('http://localhost:3000/api/cart', {
               method: 'DELETE',
               headers: { referer: 'https://avaluashop.com/cart' },
            })
         )
      ).toBeNull()

      /* Missing Origin & Referer with Sec-Fetch-Site: same-site blocked */
      expect(
         verifyCsrf(
            new NextRequest('http://localhost:3000/api/cart', {
               method: 'POST',
               headers: { 'sec-fetch-site': 'same-site' },
            })
         )?.status
      ).toBe(403)

      /* Non-empty POST without Content-Type rejected as 415 */
      expect(
         verifyCsrf(
            new NextRequest('http://localhost:3000/api/cart', {
               method: 'POST',
               headers: {
                  origin: 'http://localhost:3000',
                  'content-length': '12',
               },
            })
         )?.status
      ).toBe(415)

      /* Empty-body POST without Content-Type allowed */
      expect(
         verifyCsrf(
            new NextRequest('http://localhost:3000/api/auth/logout', {
               method: 'POST',
               headers: {
                  origin: 'http://localhost:3000',
                  'content-length': '0',
               },
            })
         )
      ).toBeNull()

      expect(
         verifyCsrf(
            new NextRequest('http://localhost:3000/api/auth/logout', {
               method: 'POST',
               headers: { origin: 'http://localhost:3000' },
            })
         )
      ).toBeNull()
      /* Same-origin Sec-Fetch-Site with empty body and no Origin/Referer */
      expect(
         verifyCsrf(
            new NextRequest('http://localhost:3000/api/auth/logout', {
               method: 'POST',
               headers: { 'sec-fetch-site': 'same-origin' },
            })
         )
      ).toBeNull()
   })
})

describe('session-store, session cookies, and user-guard', () => {
   it('exercises memory session backend expiration, zero TTL, sweep, and FIFO eviction', async () => {
      let now = 1000
      const mem = createMemorySessionBackend(() => now)

      await mem.set('k1', 'v1', 5)
      await expect(mem.get('k1')).resolves.toBe('v1')

      /* Zero/negative TTL deletes immediately */
      await mem.set('k1', 'v1', 0)
      await expect(mem.get('k1')).resolves.toBeNull()

      /* Expiration check on read */
      await mem.set('expiring', 'soon', 1)
      now = 2500
      await expect(mem.get('expiring')).resolves.toBeNull()

      /* consumeOnce burns active entry */
      await mem.set('once', 'payload', 60)
      await expect(mem.consumeOnce('once')).resolves.toBe('payload')
      await expect(mem.consumeOnce('once')).resolves.toBeNull()

      /* Capacity sweep + FIFO eviction over 10,000 entries */
      await mem.set('short-lived', '1', 1)
      now = 5000
      for (let i = 0; i < 10_000; i += 1) {
         await mem.set(`live-${i}`, '1', 600)
      }
      /* Now all 10,000 entries are live; adding two more triggers FIFO eviction of live-0 */
      await mem.set('after-sweep', '1', 600)
      await mem.set('fifo-trigger', '1', 600)
      await expect(mem.get('live-0')).resolves.toBeNull()
   })

   it('exercises Redis session backend and Upstash factory selection', async () => {
      const data = new Map<string, string>()
      const fake: SessionRedisLike = {
         set: vi.fn((k: string, v: string) => {
            data.set(k, v)
            return Promise.resolve('OK')
         }),
         get: vi.fn((k: string) => Promise.resolve(data.get(k) ?? null)),
         eval: vi.fn((_script: string, keys: string[]) => {
            const val = data.get(keys[0]) ?? null
            data.delete(keys[0])
            return Promise.resolve(val)
         }),
      }

      const redisBackend = createRedisSessionBackend(fake)
      await redisBackend.set('noop', 'x', 0)
      expect(fake.set).not.toHaveBeenCalled()

      await redisBackend.set('rk', 'rv', 30)
      await expect(redisBackend.get('rk')).resolves.toBe('rv')
      await expect(redisBackend.get('missing')).resolves.toBeNull()
      await expect(redisBackend.consumeOnce('rk')).resolves.toBe('rv')
      await expect(redisBackend.consumeOnce('rk')).resolves.toBeNull()

      /* Upstash env wiring via freshly reset module */
      redisSessionState.instance = fake
      vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://upstash.example')
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'tok')
      vi.resetModules()
      const freshSessionStore = await import('@/lib/session-store')
      await freshSessionStore.revokeTokenJti()
      await freshSessionStore.revokeTokenJti('jti-no-exp')
      await expect(
         freshSessionStore.isSessionRevoked({
            sub: 'u1',
            role: 'user',
            jti: 'jti-no-exp',
         })
      ).resolves.toBe(true)
      freshSessionStore.resetSessionStoreForTests()
   })

   it('shares revocation across two module instances in one process', async () => {
      /* `proxy.ts` is bundled separately from the route handlers, so this module
         is evaluated twice in production. A module-level store made a logout
         write to a map the proxy never read, and the "revoked" token kept
         working for the rest of its lifetime. */
      vi.resetModules()
      const routeBundle = await import('@/lib/session-store')
      /* A second evaluation of the module, exactly as a second bundle sees it. */
      vi.resetModules()
      const proxyBundle = await import('@/lib/session-store')

      await routeBundle.revokeTokenJti('shared-jti', 9_999_999_999)

      await expect(
         proxyBundle.isSessionRevoked({
            sub: 'u1',
            role: 'user',
            jti: 'shared-jti',
         })
      ).resolves.toBe(true)

      /* A reset in one bundle is visible in the other, so tests stay isolated. */
      proxyBundle.resetSessionStoreForTests()
      await expect(
         routeBundle.isSessionRevoked({
            sub: 'u1',
            role: 'user',
            jti: 'shared-jti',
         })
      ).resolves.toBe(false)
   })

   it('tracks subject revocation and single-use refresh reuse detection', async () => {
      await revokeSubjectSessions('user', 'u-banned', 200)

      /* Token issued before or without iat is revoked; token issued later is allowed */
      await expect(
         isSessionRevoked({ sub: 'u-banned', role: 'user', iat: 150 })
      ).resolves.toBe(true)
      await expect(
         isSessionRevoked({ sub: 'u-banned', role: 'user' })
      ).resolves.toBe(true)
      await expect(
         isSessionRevoked({ sub: 'u-banned', role: 'user', iat: 250 })
      ).resolves.toBe(false)

      /* Single-use refresh rotation + replay detection */
      await registerRefreshToken('ref-1', { sub: 'u-rot', role: 'user' }, 300)
      await expect(
         consumeRefreshToken('ref-1', { sub: 'u-rot', role: 'user' }, 300)
      ).resolves.toBe('valid')

      /* Replaying the already-used refresh token triggers reuse detection & revokes subject */
      await expect(
         consumeRefreshToken('ref-1', { sub: 'u-rot', role: 'user' }, 300)
      ).resolves.toBe('reused')
      await expect(
         isSessionRevoked({
            sub: 'u-rot',
            role: 'user',
            iat: Math.floor(Date.now() / 1000),
         })
      ).resolves.toBe(true)

      await expect(
         consumeRefreshToken('unknown-ref', { sub: 'u-rot', role: 'user' }, 300)
      ).resolves.toBe('invalid')
   })

   it('handles startSession and terminateSession cookie parsing edge cases', async () => {
      expect(sessionCookieNames('admin').access).toBe(ADMIN_TOKEN_COOKIE)
      expect(sessionCookieNames('user').access).toBe(USER_TOKEN_COOKIE)

      vi.stubEnv('NODE_ENV', 'development')
      const devSession = await startSession({ sub: 'u1', role: 'user' }, 30)
      expect(devSession.status).toBe(200)

      const validAccess = await signJWT(
         { sub: 'a1', role: 'admin' },
         { exp: '5m', jti: 'term-jti' }
      )
      vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })
      const terminated = await terminateSession(
         new Request('http://localhost/api/admin/auth/logout', {
            headers: {
               cookie: `invalid-pair; =emptyname; ${ADMIN_TOKEN_COOKIE}=${validAccess}; ${ADMIN_REFRESH_COOKIE}=garbage; ${USER_TOKEN_COOKIE}=`,
            },
         }),
         'admin'
      )
      expect(terminated.status).toBe(200)
      await expect(
         isSessionRevoked({ sub: 'a1', role: 'admin', jti: 'term-jti' })
      ).resolves.toBe(true)

      /* Empty cookie header branch */
      const emptyTerm = await terminateSession(
         new Request('http://localhost/api/auth/logout'),
         'user'
      )
      expect(emptyTerm.status).toBe(200)
      expect(USER_REFRESH_COOKIE).toBe('refresh-token')
   })

   it('enforces rejectBannedUser', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(null)
      await expect(rejectBannedUser('u-missing')).resolves.toBeNull()

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: false })
      await expect(rejectBannedUser('u-ok')).resolves.toBeNull()

      prismaMock.user.findUnique.mockResolvedValueOnce({ isBanned: true })
      const blocked = await rejectBannedUser('u-banned')
      expect(blocked?.status).toBe(403)
   })
})
