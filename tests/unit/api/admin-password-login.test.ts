import { POST as passwordLogin } from '@/app/api/admin/auth/password/route'
import { hashPassword } from '@/lib/password'
import { generateRecoveryCodes, hashRecoveryCodes } from '@/lib/recovery-codes'
import { ADMIN_TOKEN_COOKIE } from '@/lib/session'
import { NextRequest } from 'next/server'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const PASSWORD = 'a long enough password'

let ipCounter = 0

function nextIp() {
   ipCounter += 1

   return `198.18.${Math.floor(ipCounter / 250)}.${ipCounter % 250}`
}

function request(body: unknown, init: { ip?: string; raw?: boolean } = {}) {
   return new NextRequest('http://localhost/api/admin/auth/password', {
      method: 'POST',
      headers: {
         'content-type': 'application/json',
         'x-forwarded-for': init.ip ?? nextIp(),
      },
      body: init.raw ? (body as string) : JSON.stringify(body),
   })
}

const statusOf = async (pending: Response | Promise<Response>) => {
   const response = await pending

   return response.status
}

function silence() {
   return vi.spyOn(console, 'error').mockImplementation(() => {
      /* the route logs; assertions are on the response */
   })
}

function ownerWithPassword(hash: string, recoveryCodeHashes: string[] = []) {
   prismaMock.user.findFirst.mockResolvedValue({
      id: 'owner-1',
      passwordHash: hash,
      recoveryCodeHashes,
   })
}

beforeEach(() => {
   prismaMock.user.findFirst.mockResolvedValue(null)
   /* The recovery-code consumption is a conditional update; a successful
      single-row match is the default, and the "already spent" test overrides
      it with `count: 0`. */
   prismaMock.user.updateMany.mockResolvedValue({ count: 1 })
})

describe('POST /api/admin/auth/password', () => {
   it('issues the same admin session as the OTP flow', async () => {
      ownerWithPassword(await hashPassword(PASSWORD))

      const response = await passwordLogin(
         request({ email: 'Owner@Shop.ir', password: PASSWORD })
      )

      expect(response.status).toBe(200)
      /* The JWT never appears in the body; the session is cookie-only. */
      await expect(response.json()).resolves.toEqual({ status: 'success' })

      const cookie = response.cookies.get(ADMIN_TOKEN_COOKIE)
      expect(cookie?.httpOnly).toBe(true)
      expect(cookie?.sameSite).toBe('strict')
      /* Matched case-insensitively, so the stored row keeps its original case
         — and restricted to administrators, because `passwordHash` is a column
         customers share. Without `adminOnly()` a customer who set a storefront
         password could sign in here with it. */
      expect(prismaMock.user.findFirst).toHaveBeenCalledWith(
         expect.objectContaining({
            where: {
               email: { equals: 'owner@shop.ir', mode: 'insensitive' },
               roles: { some: {} },
            },
         })
      )
   })

   it('answers one generic 401 for a wrong password', async () => {
      ownerWithPassword(await hashPassword(PASSWORD))

      const response = await passwordLogin(
         request({ email: 'owner@shop.ir', password: 'wrong' })
      )

      expect(await statusOf(response)).toBe(401)
      expect(await response.json()).toMatchObject({
         message: 'INVALID CREDENTIALS',
      })
      expect(response.cookies.get(ADMIN_TOKEN_COOKIE)).toBeUndefined()
   })

   it('answers identically for an unknown address', async () => {
      const response = await passwordLogin(
         request({ email: 'nobody@shop.ir', password: PASSWORD })
      )

      expect(await statusOf(response)).toBe(401)
      expect(await response.json()).toMatchObject({
         message: 'INVALID CREDENTIALS',
      })
   })

   it('answers identically for an OTP-only account with no password', async () => {
      prismaMock.user.findFirst.mockResolvedValue({
         id: 'owner-1',
         passwordHash: null,
      })

      const response = await passwordLogin(
         request({ email: 'owner@shop.ir', password: PASSWORD })
      )

      expect(await statusOf(response)).toBe(401)
      expect(await response.json()).toMatchObject({
         message: 'INVALID CREDENTIALS',
      })
   })

   it('answers identically for an address that is not syntactically valid', async () => {
      const response = await passwordLogin(
         request({ email: 'not-an-address', password: PASSWORD })
      )

      expect(await statusOf(response)).toBe(401)
      expect(prismaMock.user.findFirst).not.toHaveBeenCalled()
   })

   it('answers identically for a malformed body', async () => {
      /* A Zod failure must not become a distinguishable 400. */
      expect(
         await statusOf(
            await passwordLogin(request({ email: 'owner@shop.ir' }))
         )
      ).toBe(401)

      expect(
         await statusOf(await passwordLogin(request('{oops', { raw: true })))
      ).toBe(401)
   })

   it('does not reveal a truncated hash', async () => {
      ownerWithPassword('$argon2id$truncated')

      expect(
         await statusOf(
            await passwordLogin(
               request({ email: 'owner@shop.ir', password: PASSWORD })
            )
         )
      ).toBe(401)
   })

   it('locks out after five wrong passwords for one address', async () => {
      ownerWithPassword(await hashPassword(PASSWORD))
      const ip = '198.51.100.31'
      const statuses: number[] = []

      for (let attempt = 0; attempt < 6; attempt++) {
         statuses.push(
            await statusOf(
               await passwordLogin(
                  request({ email: 'owner@shop.ir', password: 'wrong' }, { ip })
               )
            )
         )
      }

      expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401])
      expect(statuses.at(-1)).toBe(429)
   })

   it('clears the failure budget after a successful sign-in', async () => {
      ownerWithPassword(await hashPassword(PASSWORD))
      const ip = '198.51.100.32'

      for (let attempt = 0; attempt < 4; attempt++) {
         await passwordLogin(
            request({ email: 'owner@shop.ir', password: 'wrong' }, { ip })
         )
      }

      expect(
         await statusOf(
            await passwordLogin(
               request({ email: 'owner@shop.ir', password: PASSWORD }, { ip })
            )
         )
      ).toBe(200)

      /* The window was reset, so another four failures are still allowed. */
      expect(
         await statusOf(
            await passwordLogin(
               request({ email: 'owner@shop.ir', password: 'wrong' }, { ip })
            )
         )
      ).toBe(401)
   })

   it('caps attempts per address across many source addresses', async () => {
      ownerWithPassword(await hashPassword(PASSWORD))
      const statuses: number[] = []

      for (let attempt = 0; attempt < 21; attempt++) {
         statuses.push(
            await statusOf(
               await passwordLogin(
                  request({ email: 'owner@shop.ir', password: 'wrong' })
               )
            )
         )
      }

      /* The per-(IP, address) bucket caps one caller at five; the target bucket
         is what stops a pool of addresses from getting five guesses each. */
      expect(statuses.slice(0, 20)).toEqual(
         Array.from({ length: 20 }, () => 401)
      )
      expect(statuses.at(-1)).toBe(429)
   })

   it('caps attempts per source address across many targets', async () => {
      prismaMock.user.findFirst.mockResolvedValue(null)
      const ip = '198.51.100.44'
      const statuses: number[] = []

      for (let attempt = 0; attempt < 21; attempt++) {
         statuses.push(
            await statusOf(
               await passwordLogin(
                  request(
                     { email: `target-${attempt}@shop.ir`, password: 'wrong' },
                     { ip }
                  )
               )
            )
         )
      }

      expect(statuses.slice(0, 20)).toEqual(
         Array.from({ length: 20 }, () => 401)
      )
      expect(statuses.at(-1)).toBe(429)
   })

   it('accepts a one-time recovery code in the password field', async () => {
      /* The mailbox-free door: on a deployment whose SMTP is down this is the
         only way back in, and it must issue the same session a password does. */
      const [code] = generateRecoveryCodes(1)
      ownerWithPassword('argon2id$not-matching', hashRecoveryCodes([code]))

      const response = await passwordLogin(
         request({ email: 'owner@shop.ir', password: code })
      )

      expect(response.status).toBe(200)
      expect(response.cookies.get(ADMIN_TOKEN_COOKIE)?.value).toBeTruthy()
      /* Consumed: the stored list no longer holds that digest. */
      const update = prismaMock.user.updateMany.mock.calls[0][0] as {
         data: { recoveryCodeHashes: string[] }
      }
      expect(update.data.recoveryCodeHashes).toEqual([])
   })

   it('accepts a recovery code typed with spaces or capitals', async () => {
      const [code] = generateRecoveryCodes(1)
      ownerWithPassword(
         'argon2id$not-matching',
         hashRecoveryCodes([code])
      )

      const response = await passwordLogin(
         request({
            email: 'owner@shop.ir',
            password: `${code.slice(0, 4)} ${code.slice(4).toUpperCase()}`,
         })
      )

      expect(response.status).toBe(200)
   })

   it('refuses a recovery code that was already spent', async () => {
      /* Two requests with the same code: the conditional update is the lock.
         The code IS in the stored list — so the lookup finds it — and the
         update is what reports that another request consumed it first. */
      const [code] = generateRecoveryCodes(1)
      ownerWithPassword('argon2id$not-matching', hashRecoveryCodes([code]))
      prismaMock.user.updateMany.mockResolvedValue({ count: 0 })

      const response = await passwordLogin(
         request({ email: 'owner@shop.ir', password: code })
      )

      expect(response.status).toBe(401)
      /* The branch that matters: the write was attempted and refused. */
      expect(prismaMock.user.updateMany).toHaveBeenCalledTimes(1)
   })

   it('refuses a wrong value even when codes are present', async () => {
      const [issued] = generateRecoveryCodes(1)
      ownerWithPassword('argon2id$not-matching', hashRecoveryCodes([issued]))

      const response = await passwordLogin(
         request({ email: 'owner@shop.ir', password: 't-h-i-s-i-s-w-r-o-n-g' })
      )

      expect(response.status).toBe(401)
      expect(prismaMock.user.updateMany).not.toHaveBeenCalled()
   })

   it('answers 500 for an unexpected database failure', async () => {
      const errorSpy = silence()
      prismaMock.user.findFirst.mockRejectedValue(new Error('disk full'))

      const response = await passwordLogin(
         request({ email: 'owner@shop.ir', password: PASSWORD })
      )

      expect(await statusOf(response)).toBe(500)
      expect(await response.json()).toMatchObject({ message: 'Internal error' })
      expect(errorSpy).toHaveBeenCalled()
   })
})
