import {
   POST as adminLogout,
   GET as adminLogoutGET,
} from '@/app/api/admin/auth/logout/route'
import { POST as adminEmailTry } from '@/app/api/admin/auth/otp/email/try/route'
import { POST as adminEmailVerify } from '@/app/api/admin/auth/otp/email/verify/route'
import { POST as logout, GET as logoutGET } from '@/app/api/auth/logout/route'
import { POST as emailTry } from '@/app/api/auth/otp/email/try/route'
import { POST as emailVerify } from '@/app/api/auth/otp/email/verify/route'
import { POST as phoneTry } from '@/app/api/auth/otp/phone/try/route'
import { POST as phoneVerify } from '@/app/api/auth/otp/phone/verify/route'
import { signJWT } from '@/lib/jwt'
import { sendMail } from '@/lib/mail'
import { hashOtp } from '@/lib/otp'
import { isSessionRevoked } from '@/lib/session-store'
import { sendTransactionalSMS } from '@/lib/sms'
import { NextRequest } from 'next/server'

import { ipv4 } from '../support/ip'
import { prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('@/lib/mail', () => ({
   sendMail: vi.fn(() => Promise.resolve()),
}))
vi.mock('@/lib/sms', () => ({
   sendTransactionalSMS: vi.fn(() => Promise.resolve()),
}))

/* A fixed code keeps the assertions readable. The real HMAC still runs. */
vi.mock('@/lib/otp', async (importOriginal) => ({
   ...(await importOriginal<typeof import('@/lib/otp')>()),
   generateOtp: () => '123456',
}))

const CODE = '123456'
const statusOf = async (pending: Promise<Response>) => {
   const response = await pending
   return response.status
}
const FUTURE = () => new Date(Date.now() + 4 * 60_000)

let seq = 0
let currentIp = ''

const request = (body: unknown, extra: Record<string, string> = {}) =>
   new NextRequest('http://localhost/api/auth', {
      method: 'POST',
      headers: {
         'content-type': 'application/json',
         'x-forwarded-for': currentIp,
         ...extra,
      },
      body: JSON.stringify(body),
   })

const brokenRequest = () =>
   new NextRequest('http://localhost/api/auth', {
      method: 'POST',
      headers: {
         'content-type': 'application/json',
         'x-forwarded-for': currentIp,
      },
      body: '{not json',
   })

/** A stored challenge as the verify routes read it back. */
const challenge = ({
   identifier = 'buyer@example.com',
   ...overrides
}: { identifier?: string } & Record<string, unknown> = {}) => ({
   id: 'account-1',
   isBanned: false,
   otpHash: hashOtp(identifier, CODE),
   otpExpiresAt: FUTURE(),
   otpAttempts: 0,
   ...overrides,
})

const zodError = async () => {
   const { ZodError } = await import('zod')
   return new ZodError([
      { code: 'custom', message: 'bad row', path: ['email'] },
   ])
}

const cookieHeader = (response: Response, name: string) =>
   response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith(`${name}=`)) ?? ''

beforeEach(() => {
   silenceConsole()
   seq += 1
   currentIp = ipv4(10, 0, Math.floor(seq / 250), seq % 250)

   prismaMock.user.findUnique.mockResolvedValue(null)
   prismaMock.user.upsert.mockResolvedValue({ id: 'account-1' })
   prismaMock.user.updateMany.mockResolvedValue({ count: 1 })
   prismaMock.user.update.mockImplementation(({ data }) =>
      Promise.resolve({ id: 'account-1', ...data })
   )
   prismaMock.owner.findFirst.mockResolvedValue(null)
   prismaMock.owner.update.mockResolvedValue({ id: 'owner-1' })
   prismaMock.owner.updateMany.mockResolvedValue({ count: 1 })
   vi.mocked(sendMail).mockClear()
   vi.mocked(sendTransactionalSMS).mockClear()
})

describe('POST /api/auth/otp/email/try', () => {
   it('stores only a hash of a six-digit code and returns constant anti-enumeration shape', async () => {
      const response = await emailTry(request({ email: 'Buyer@Example.com' }))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         status: 'success',
         email: 'buyer@example.com',
      })

      const { create } = prismaMock.user.upsert.mock.calls[0][0]
      expect(create.email).toBe('buyer@example.com')
      expect(create.otpHash).toBe(hashOtp('buyer@example.com', CODE))
      expect(create.otpHash).not.toContain(CODE)
      expect(create.otpAttempts).toBe(0)
      expect(create.otpExpiresAt.getTime()).toBeGreaterThan(Date.now())
      expect(create).not.toHaveProperty('OTP')
      /* The unsubscribe credential is minted with the account: the column's
         `cuid()` default is enumerable and the delete route rejects it. */
      expect(create.emailUnsubscribeToken).toMatch(/^[A-Za-z0-9_-]{43}$/)
      expect(sendMail).toHaveBeenCalledWith(
         expect.objectContaining({ to: 'buyer@example.com' })
      )
   })

   it('still answers identically when mail fails, cooling down, or user is banned', async () => {
      vi.mocked(sendMail).mockRejectedValueOnce(new Error('smtp down'))
      const res1 = await emailTry(request({ email: 'buyer@example.com' }))
      await expect(res1.json()).resolves.toEqual({
         status: 'success',
         email: 'buyer@example.com',
      })

      prismaMock.user.findUnique.mockResolvedValueOnce({
         isBanned: false,
         otpExpiresAt: new Date(Date.now() + 4 * 60_000 + 30_000),
      })
      const res2 = await emailTry(request({ email: 'buyer@example.com' }))
      expect(res2.status).toBe(200)
      expect(prismaMock.user.upsert).toHaveBeenCalledTimes(1)

      prismaMock.user.findUnique.mockResolvedValueOnce({
         isBanned: true,
         otpExpiresAt: null,
      })
      const res3 = await emailTry(request({ email: 'buyer@example.com' }))
      expect(res3.status).toBe(200)
      expect(prismaMock.user.upsert).toHaveBeenCalledTimes(1)
   })

   it('validates input BEFORE consuming rate-limit budget', async () => {
      for (let i = 0; i < 10; i += 1) {
         const bad = await emailTry(request({ email: 'not-an-email' }))
         expect(bad.status).toBe(400)
      }
      expect(prismaMock.user.upsert).not.toHaveBeenCalled()

      /* Valid request from the same IP still succeeds because invalid ones did not burn quota. */
      const good = await emailTry(request({ email: 'buyer@example.com' }))
      expect(good.status).toBe(200)
   })

   it('rate limits per-target and per-IP sends', async () => {
      /* Existing accounts, so the separate "new accounts per IP" budget is not
         the one that fires here. */
      prismaMock.user.findUnique.mockResolvedValue({ id: 'account-1' })
      for (let index = 0; index < 6; index += 1) {
         expect(
            await statusOf(emailTry(request({ email: 'buyer@example.com' })))
         ).toBe(200)
      }
      expect(
         await statusOf(emailTry(request({ email: 'buyer@example.com' })))
      ).toBe(429)

      /* Exhaust the per-IP cap (20/10m). Each request targets a *known* address
         that is cooling down, so no code is issued, no daily budget is spent
         and the per-target bucket is never the one that fires. */
      prismaMock.user.findUnique.mockResolvedValue({
         isBanned: false,
         otpExpiresAt: FUTURE(),
      })
      const rotatingIp = '198.51.100.200'
      for (let index = 0; index < 20; index += 1) {
         expect(
            await statusOf(
               emailTry(
                  request(
                     { email: `member${index}@example.com` },
                     { 'x-forwarded-for': rotatingIp }
                  )
               )
            )
         ).toBe(200)
      }
      expect(
         await statusOf(
            emailTry(
               request(
                  { email: 'member99@example.com' },
                  { 'x-forwarded-for': rotatingIp }
               )
            )
         )
      ).toBe(429)
   })

   it('cannot lock a victim out by exhausting their daily quota with cooldown answers', async () => {
      /* The daily cap is per address and global. Charged up front, fifteen
         requests from anyone for one address used the whole budget and the
         victim could not start a sign-in for 24 hours, even though no mail was
         ever sent. Cooldown answers must not spend it: the victim's own next
         request has to be served. */
      const victim = 'victim@example.com'
      prismaMock.user.findUnique.mockResolvedValue({
         isBanned: false,
         otpExpiresAt: FUTURE(),
      })

      /* A different caller each time, all aimed at the same address, and every
         one of them is inside the resend cooldown so no mail is sent. That
         leaves the shared per-address daily bucket as the only thing that could
         refuse the victim's own request — which is exactly the attack. */
      /* `FUTURE()` sits exactly on the cooldown boundary (issued 60s ago), so
         the fixture adds half a minute to be unambiguously cooling down. */
      const coolingDown = new Date(Date.now() + 4 * 60_000 + 30_000)
      for (let index = 0; index < 20; index += 1) {
         prismaMock.user.findUnique.mockResolvedValue({
            isBanned: false,
            otpExpiresAt: coolingDown,
         })
         expect(
            await statusOf(
               emailTry(
                  request(
                     { email: victim },
                     { 'x-forwarded-for': ipv4(203, 0, 113, index) }
                  )
               )
            )
         ).toBe(200)
      }

      /* The victim signs in for real: not cooling down, brand-new IP, so
         neither per-IP budget nor the per-target send cap is what decides. */
      prismaMock.user.findUnique.mockResolvedValue(null)
      expect(
         await statusOf(
            emailTry(
               request(
                  { email: victim },
                  { 'x-forwarded-for': ipv4(198, 51, 100, 7) }
               )
            )
         )
      ).toBe(200)
      expect(sendMail).toHaveBeenCalled()
   })

   it('answers 429 when the per-address daily delivery budget is spent', async () => {
      /* Fifteen codes for one address in a day is the ceiling; the sixteenth
         request is refused rather than silently swallowed. Each request comes
         from a fresh caller so only the shared per-address bucket decides. */
      const target = 'budget@example.com'
      prismaMock.user.findUnique.mockResolvedValue(null)

      for (let index = 0; index < 15; index += 1) {
         expect(
            await statusOf(
               emailTry(
                  request(
                     { email: target },
                     { 'x-forwarded-for': ipv4(198, 51, 101, index) }
                  )
               )
            )
         ).toBe(200)
      }

      expect(
         await statusOf(
            emailTry(
               request(
                  { email: target },
                  { 'x-forwarded-for': ipv4(198, 51, 101, 40) }
               )
            )
         )
      ).toBe(429)
   })

   it('caps how many new accounts one address may plant', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null)
      const ip = '192.0.2.77'

      /* Five new addresses a day per caller; a stranger can no longer create
         thousands of rows by typing addresses into the login form. */
      for (let index = 0; index < 5; index += 1) {
         expect(
            await statusOf(
               emailTry(
                  request(
                     { email: `plant${index}@example.com` },
                     { 'x-forwarded-for': ip }
                  )
               )
            )
         ).toBe(200)
      }
      expect(
         await statusOf(
            emailTry(
               request(
                  { email: 'plant6@example.com' },
                  { 'x-forwarded-for': ip }
               )
            )
         )
      ).toBe(429)
   })

   it('answers 500 with a generic message for malformed JSON or DB failure, and 400 for persistence ZodError', async () => {
      const broken = await emailTry(brokenRequest())
      expect(broken.status).toBe(500)

      prismaMock.user.upsert.mockRejectedValueOnce(
         new Error('relation "User" secret detail')
      )
      const dbErr = await emailTry(request({ email: 'buyer@example.com' }))
      expect(dbErr.status).toBe(500)
      expect(JSON.stringify(await dbErr.json())).not.toContain('secret detail')

      prismaMock.user.upsert.mockRejectedValueOnce(await zodError())
      const zodRes = await emailTry(request({ email: 'buyer@example.com' }))
      expect(zodRes.status).toBe(400)
   })
})

describe('POST /api/auth/otp/email/verify', () => {
   it('issues HttpOnly cookies without leaking raw JWT in body, clears OTP, and marks verified', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: 'buyer@example.com' })
      )

      const response = await emailVerify(
         request({ email: 'Buyer@Example.com', OTP: CODE })
      )

      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body).toEqual({ status: 'success' })
      expect(body).not.toHaveProperty('token')
      expect(cookieHeader(response, 'token')).toContain('HttpOnly')
      expect(cookieHeader(response, 'refresh-token')).toContain('HttpOnly')
      expect(cookieHeader(response, 'logged-in')).toContain('logged-in=true')

      expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
         where: expect.objectContaining({
            id: 'account-1',
            otpAttempts: { lt: 5 },
         }),
         data: { otpAttempts: { increment: 1 } },
      })
      expect(prismaMock.user.update).toHaveBeenCalledWith({
         where: { id: 'account-1' },
         data: {
            isEmailVerified: true,
            otpHash: null,
            otpExpiresAt: null,
            otpAttempts: 0,
         },
      })
   })

   it('blocks banned users without leaking ban status on OTP verify', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: 'buyer@example.com', isBanned: true })
      )

      const response = await emailVerify(
         request({ email: 'buyer@example.com', OTP: CODE })
      )
      expect(response.status).toBe(401)
      await expect(response.json()).resolves.toMatchObject({
         message: 'INVALID OTP',
      })
   })

   it('accepts a guest cart on the way in', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: 'buyer@example.com' })
      )

      const response = await emailVerify(
         request({ email: 'buyer@example.com', OTP: CODE, cart: { items: [] } })
      )

      expect(response.status).toBe(200)
   })

   it('rejects wrong, unknown, expired, empty, exhausted, or raced OTPs', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: 'buyer@example.com' })
      )
      const wrong = await emailVerify(
         request({ email: 'buyer@example.com', OTP: '000000' })
      )
      expect(wrong.status).toBe(401)

      const unknown = await emailVerify(
         request({ email: 'ghost@example.com', OTP: CODE })
      )
      expect(unknown.status).toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({
            identifier: 'buyer2@example.com',
            otpExpiresAt: new Date(Date.now() - 1),
         })
      )
      expect(
         await statusOf(
            emailVerify(request({ email: 'buyer2@example.com', OTP: CODE }))
         )
      ).toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({
            identifier: 'buyer3@example.com',
            otpHash: null,
            otpExpiresAt: null,
         })
      )
      expect(
         await statusOf(
            emailVerify(request({ email: 'buyer3@example.com', OTP: CODE }))
         )
      ).toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: 'buyer4@example.com', otpAttempts: 5 })
      )
      expect(
         await statusOf(
            emailVerify(request({ email: 'buyer4@example.com', OTP: CODE }))
         )
      ).toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: 'buyer5@example.com' })
      )
      prismaMock.user.updateMany.mockResolvedValueOnce({ count: 0 })
      expect(
         await statusOf(
            emailVerify(request({ email: 'buyer5@example.com', OTP: CODE }))
         )
      ).toBe(401)
   })

   it('locks out per target (5) and per IP (15)', async () => {
      for (let index = 0; index < 5; index += 1) {
         prismaMock.user.findUnique.mockResolvedValueOnce(
            challenge({ identifier: 'buyer@example.com' })
         )
         expect(
            await statusOf(
               emailVerify(
                  request({ email: 'buyer@example.com', OTP: '111111' })
               )
            )
         ).toBe(401)
      }
      expect(
         await statusOf(
            emailVerify(request({ email: 'buyer@example.com', OTP: '111111' }))
         )
      ).toBe(429)

      const sprayIp = '198.51.100.201'
      for (let index = 0; index < 20; index += 1) {
         expect(
            await statusOf(
               emailVerify(
                  request(
                     { email: `victim${index}@example.com`, OTP: '111111' },
                     { 'x-forwarded-for': sprayIp }
                  )
               )
            )
         ).toBe(401)
      }
      expect(
         await statusOf(
            emailVerify(
               request(
                  { email: 'victim99@example.com', OTP: '111111' },
                  { 'x-forwarded-for': sprayIp }
               )
            )
         )
      ).toBe(429)
   })

   it('validates body before rate-limit and maps malformed/Zod/DB errors', async () => {
      expect(
         await statusOf(
            emailVerify(request({ email: 'buyer@example.com', OTP: '12345' }))
         )
      ).toBe(400)
      expect(await statusOf(emailVerify(brokenRequest()))).toBe(500)

      prismaMock.user.findUnique.mockRejectedValueOnce('boom')
      expect(
         await statusOf(
            emailVerify(request({ email: 'buyer@example.com', OTP: CODE }))
         )
      ).toBe(500)

      prismaMock.user.findUnique.mockRejectedValueOnce(await zodError())
      expect(
         await statusOf(
            emailVerify(request({ email: 'buyer@example.com', OTP: CODE }))
         )
      ).toBe(400)
   })
})

describe('POST /api/auth/otp/phone/try & verify', () => {
   it('sends SMS, hides delivery/cooldown/ban state, and enforces rate limits', async () => {
      const response = await phoneTry(request({ phone: '09123456789' }))

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         status: 'success',
         phone: '09123456789',
      })

      const { create } = prismaMock.user.upsert.mock.calls[0][0]
      expect(create.otpHash).toBe(hashOtp('09123456789', CODE))
      expect(create.emailUnsubscribeToken).toMatch(/^[A-Za-z0-9_-]{43}$/)
      expect(sendTransactionalSMS).toHaveBeenCalledWith(
         expect.objectContaining({
            Parameters: [{ name: 'Code', value: CODE }],
         })
      )

      vi.mocked(sendTransactionalSMS).mockRejectedValueOnce(
         new Error('gateway down')
      )
      expect(await statusOf(phoneTry(request({ phone: '09123456789' })))).toBe(
         200
      )

      prismaMock.user.findUnique.mockResolvedValueOnce({
         isBanned: false,
         otpExpiresAt: new Date(Date.now() + 4 * 60_000 + 30_000),
      })
      expect(await statusOf(phoneTry(request({ phone: '09123456789' })))).toBe(
         200
      )

      prismaMock.user.findUnique.mockResolvedValueOnce({
         isBanned: true,
         otpExpiresAt: null,
      })
      expect(await statusOf(phoneTry(request({ phone: '09123456789' })))).toBe(
         200
      )

      expect(await statusOf(phoneTry(request({ phone: '12' })))).toBe(400)
      expect(await statusOf(phoneTry(brokenRequest()))).toBe(500)

      prismaMock.user.upsert.mockRejectedValueOnce(await zodError())
      expect(await statusOf(phoneTry(request({ phone: '09123456789' })))).toBe(
         400
      )
   })

   it('rate limits repeated phone sends', async () => {
      for (let index = 0; index < 6; index += 1) {
         expect(
            await statusOf(phoneTry(request({ phone: '09123456789' })))
         ).toBe(200)
      }
      expect(await statusOf(phoneTry(request({ phone: '09123456789' })))).toBe(
         429
      )
   })

   it('verifies phone OTP, blocks banned accounts, and handles errors/lockouts', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: '09123456789' })
      )
      const ok = await phoneVerify(
         request({ phone: '09123456789', OTP: CODE, cart: { items: [] } })
      )
      expect(ok.status).toBe(200)
      expect(cookieHeader(ok, 'token')).toContain('token=')

      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: '09123456789', isBanned: true })
      )
      expect(
         await statusOf(
            phoneVerify(request({ phone: '09123456789', OTP: CODE }))
         )
      ).toBe(401)

      expect(
         await statusOf(
            phoneVerify(request({ phone: '09129999999', OTP: CODE }))
         )
      ).toBe(401)

      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: '09123456789' })
      )
      prismaMock.user.updateMany.mockResolvedValueOnce({ count: 0 })
      expect(
         await statusOf(
            phoneVerify(request({ phone: '09123456789', OTP: CODE }))
         )
      ).toBe(401)

      for (let index = 0; index < 4; index += 1) {
         prismaMock.user.findUnique.mockResolvedValueOnce(
            challenge({ identifier: '09123456780' })
         )
         await phoneVerify(request({ phone: '09123456780', OTP: '999999' }))
      }
      prismaMock.user.findUnique.mockResolvedValueOnce(
         challenge({ identifier: '09123456780' })
      )
      await phoneVerify(request({ phone: '09123456780', OTP: '999999' }))
      expect(
         await statusOf(
            phoneVerify(request({ phone: '09123456780', OTP: CODE }))
         )
      ).toBe(429)

      expect(
         await statusOf(
            phoneVerify(request({ phone: '09123456789', OTP: 'abc' }))
         )
      ).toBe(400)
      expect(await statusOf(phoneVerify(brokenRequest()))).toBe(500)

      prismaMock.user.findUnique.mockRejectedValueOnce('boom')
      expect(
         await statusOf(
            phoneVerify(request({ phone: '09123456789', OTP: CODE }))
         )
      ).toBe(500)

      prismaMock.user.findUnique.mockRejectedValueOnce(await zodError())
      expect(
         await statusOf(
            phoneVerify(request({ phone: '09123456789', OTP: CODE }))
         )
      ).toBe(400)
   })
})

describe('POST /api/admin/auth/otp/email/{try,verify}', () => {
   it('stores a hashed code on the owner, stays silent on unknown/cooldown/SMTP error, and rate-limits', async () => {
      prismaMock.owner.findFirst.mockResolvedValueOnce({
         id: 'owner-1',
         otpExpiresAt: null,
      })

      const response = await adminEmailTry(
         request({ email: 'Owner@Example.com' })
      )
      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         status: 'success',
         email: 'owner@example.com',
      })
      expect(prismaMock.owner.update.mock.calls[0][0].data.otpHash).toBe(
         hashOtp('owner@example.com', CODE)
      )

      const unknown = await adminEmailTry(
         request({ email: 'nobody@example.com' })
      )
      expect(unknown.status).toBe(200)

      prismaMock.owner.findFirst.mockResolvedValueOnce({
         id: 'owner-1',
         otpExpiresAt: new Date(Date.now() + 4 * 60_000 + 30_000),
      })
      expect(
         await statusOf(adminEmailTry(request({ email: 'owner@example.com' })))
      ).toBe(200)

      prismaMock.owner.findFirst.mockResolvedValueOnce({
         id: 'owner-1',
         otpExpiresAt: null,
      })
      vi.mocked(sendMail).mockRejectedValueOnce(new Error('smtp down'))
      expect(
         await statusOf(adminEmailTry(request({ email: 'owner@example.com' })))
      ).toBe(200)

      expect(await statusOf(adminEmailTry(request({ email: 'nope' })))).toBe(
         400
      )
      expect(await statusOf(adminEmailTry(brokenRequest()))).toBe(500)

      prismaMock.owner.findFirst.mockRejectedValueOnce(await zodError())
      expect(
         await statusOf(adminEmailTry(request({ email: 'owner2@example.com' })))
      ).toBe(400)

      for (let index = 0; index < 6; index += 1) {
         expect(
            await statusOf(
               adminEmailTry(request({ email: 'rate@example.com' }))
            )
         ).toBe(200)
      }
      expect(
         await statusOf(adminEmailTry(request({ email: 'rate@example.com' })))
      ).toBe(429)
   })

   it('refuses a sixteenth admin code in a day for the same address', async () => {
      /* Fifteen deliveries per admin address per day, spent only when a code is
         really issued. */
      prismaMock.owner.findFirst.mockResolvedValue({
         id: 'owner-1',
         otpExpiresAt: null,
      })

      for (let index = 0; index < 15; index += 1) {
         expect(
            await statusOf(
               adminEmailTry(
                  request(
                     { email: 'cap@example.com' },
                     { 'x-forwarded-for': ipv4(203, 0, 113, 200 + index) }
                  )
               )
            )
         ).toBe(200)
      }

      expect(
         await statusOf(
            adminEmailTry(
               request(
                  { email: 'cap@example.com' },
                  { 'x-forwarded-for': ipv4(203, 0, 113, 250) }
               )
            )
         )
      ).toBe(429)
   })

   it('issues an admin-token session cookie with SameSite=Strict and handles errors/lockouts', async () => {
      prismaMock.owner.findFirst.mockResolvedValueOnce(
         challenge({ id: 'owner-1', identifier: 'owner@example.com' })
      )

      const response = await adminEmailVerify(
         request({ email: 'owner@example.com', OTP: CODE })
      )

      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body).toEqual({ status: 'success' })
      expect(body).not.toHaveProperty('token')
      expect(cookieHeader(response, 'admin-token')).toContain('Max-Age=3600')
      expect(cookieHeader(response, 'admin-token')).toMatch(/SameSite=strict/i)
      expect(cookieHeader(response, 'admin-refresh-token')).toContain(
         'Max-Age=28800'
      )

      prismaMock.owner.findFirst.mockResolvedValueOnce(
         challenge({ id: 'owner-1', identifier: 'owner@example.com' })
      )
      expect(
         await statusOf(
            adminEmailVerify(
               request({ email: 'owner@example.com', OTP: '000001' })
            )
         )
      ).toBe(401)

      expect(
         await statusOf(
            adminEmailVerify(
               request({ email: 'nobody@example.com', OTP: CODE })
            )
         )
      ).toBe(401)

      prismaMock.owner.findFirst.mockResolvedValueOnce(
         challenge({ id: 'owner-1', identifier: 'owner2@example.com' })
      )
      prismaMock.owner.updateMany.mockResolvedValueOnce({ count: 0 })
      expect(
         await statusOf(
            adminEmailVerify(
               request({ email: 'owner2@example.com', OTP: CODE })
            )
         )
      ).toBe(401)

      for (let index = 0; index < 5; index += 1) {
         prismaMock.owner.findFirst.mockResolvedValueOnce(
            challenge({ id: 'owner-1', identifier: 'lock@example.com' })
         )
         await adminEmailVerify(
            request({ email: 'lock@example.com', OTP: '111111' })
         )
      }
      expect(
         await statusOf(
            adminEmailVerify(request({ email: 'lock@example.com', OTP: CODE }))
         )
      ).toBe(429)

      expect(
         await statusOf(
            adminEmailVerify(request({ email: 'owner@example.com', OTP: '1' }))
         )
      ).toBe(400)
      expect(await statusOf(adminEmailVerify(brokenRequest()))).toBe(500)

      prismaMock.owner.findFirst.mockRejectedValueOnce('boom')
      expect(
         await statusOf(
            adminEmailVerify(request({ email: 'owner@example.com', OTP: CODE }))
         )
      ).toBe(500)
   })
})

describe('logout endpoints (POST + session revocation, 405 on GET)', () => {
   it('revokes user session tokens on POST /api/auth/logout and rejects GET with 405', async () => {
      const accessToken = await signJWT(
         { sub: 'u1', role: 'user' },
         { exp: '5m', jti: 'user-logout-jti' }
      )
      const req = new NextRequest('http://localhost/api/auth/logout', {
         method: 'POST',
         headers: { cookie: `token=${accessToken}` },
      })

      const response = await logout(req)
      const cookies = response.headers.getSetCookie().join(';')

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         status: 'success',
         message: 'LOGGED_OUT',
      })
      expect(cookies).toContain('token=')
      expect(cookies).toContain('logged-in=')
      await expect(
         isSessionRevoked({ sub: 'u1', role: 'user', jti: 'user-logout-jti' })
      ).resolves.toBe(true)

      const getRes = logoutGET()
      expect(getRes.status).toBe(405)
      expect(getRes.headers.get('Allow')).toBe('POST')
   })

   it('revokes admin session tokens on POST /api/admin/auth/logout and rejects GET with 405', async () => {
      const adminToken = await signJWT(
         { sub: 'a1', role: 'admin' },
         { exp: '5m', jti: 'admin-logout-jti' }
      )
      const req = new NextRequest('http://localhost/api/admin/auth/logout', {
         method: 'POST',
         headers: { cookie: `admin-token=${adminToken}` },
      })

      const response = await adminLogout(req)
      const cookies = response.headers.getSetCookie().join(';')

      expect(response.status).toBe(200)
      expect(cookies).toContain('admin-token=')
      await expect(
         isSessionRevoked({ sub: 'a1', role: 'admin', jti: 'admin-logout-jti' })
      ).resolves.toBe(true)

      const getRes = adminLogoutGET()
      expect(getRes.status).toBe(405)
      expect(getRes.headers.get('Allow')).toBe('POST')
   })
})
