import { POST as uploadSignPOST } from '@/app/api/admin/uploads/sign/route'
import {
   DELETE as adminUserDELETE,
   PATCH as adminUserPATCH,
} from '@/app/api/admin/users/[userId]/route'
import { POST as refreshPOST } from '@/app/api/auth/refresh/route'
import { POST as cartPOST } from '@/app/api/cart/route'
import { GET as healthGET } from '@/app/api/health/route'
import { POST as refundPOST } from '@/app/api/orders/[orderId]/refund/route'
import { POST as ordersPOST } from '@/app/api/orders/route'
import { POST as tabapayPOST } from '@/app/api/payments/tabapay/route'
import {
   DELETE as reviewsDELETE,
   POST as reviewsPOST,
} from '@/app/api/products/[productId]/reviews/route'
import { JWT_AUDIENCE, JWT_ISSUER, signJWT } from '@/lib/jwt'
import { ADMIN_REFRESH_COOKIE, USER_REFRESH_COOKIE } from '@/lib/session'
import {
   isSessionRevoked,
   registerRefreshToken,
   revokeTokenJti,
} from '@/lib/session-store'
import { NextRequest } from 'next/server'

import {
   ADMIN,
   USER,
   call,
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

beforeEach(() => {
   silenceConsole()
   /* The gate reads `User` on every admin call, and `resetPrismaMock` between
      files does not run mid-suite — so a `mockReset()` in an earlier test of
      this file leaves no default and every admin call answers 403. */
   mockUserReads(prismaMock, null)
})

afterEach(() => {
   vi.unstubAllEnvs()
})

describe('POST /api/auth/refresh', () => {
   it('rotates valid user and admin refresh cookies and rejects missing, access, revoked, reused, banned, or deleted accounts', async () => {
      /* Missing cookie */
      const noCookie = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
         })
      )
      expect(noCookie.status).toBe(401)

      /* Malformed JWT */
      const badJwt = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: { cookie: `${ADMIN_REFRESH_COOKIE}=garbage` },
         })
      )
      expect(badJwt.status).toBe(401)

      /* Access token presented instead of refresh token */
      const accessOnly = await signJWT(
         { sub: 'u1', role: 'user' },
         { exp: '5m' }
      )
      const accessRes = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: { cookie: `${USER_REFRESH_COOKIE}=${accessOnly}` },
         })
      )
      expect(accessRes.status).toBe(401)

      /* Revoked refresh token */
      const revokedRefresh = await signJWT(
         { sub: 'u1', role: 'user', type: 'refresh' },
         { exp: '7d', jti: 'rev-ref-1' }
      )
      await revokeTokenJti('rev-ref-1', Math.floor(Date.now() / 1000) + 600)
      const revRes = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: { cookie: `${USER_REFRESH_COOKIE}=${revokedRefresh}` },
         })
      )
      expect(revRes.status).toBe(401)

      /* Unregistered / replayed refresh token */
      const unregistered = await signJWT(
         { sub: 'u1', role: 'user', type: 'refresh' },
         { exp: '7d', jti: 'unreg-ref' }
      )
      const unregRes = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: { cookie: `${USER_REFRESH_COOKIE}=${unregistered}` },
         })
      )
      expect(unregRes.status).toBe(401)

      /* Banned user on refresh */
      const bannedRef = await signJWT(
         { sub: 'u-ban', role: 'user', type: 'refresh' },
         { exp: '7d', jti: 'ban-ref' }
      )
      await registerRefreshToken('ban-ref', { sub: 'u-ban', role: 'user' }, 600)
      prismaMock.user.findUnique.mockResolvedValueOnce({
         id: 'u-ban',
         isBanned: true,
      })
      const banRes = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: { cookie: `${USER_REFRESH_COOKIE}=${bannedRef}` },
         })
      )
      expect(banRes.status).toBe(401)

      /* Valid user rotation */
      const validUserRef = await signJWT(
         { sub: 'u-good', role: 'user', type: 'refresh' },
         { exp: '7d', jti: 'good-user-ref' }
      )
      await registerRefreshToken(
         'good-user-ref',
         { sub: 'u-good', role: 'user' },
         600
      )
      prismaMock.user.findUnique.mockResolvedValueOnce({
         id: 'u-good',
         isBanned: false,
      })
      const okUser = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: { cookie: `${USER_REFRESH_COOKIE}=${validUserRef}` },
         })
      )
      expect(okUser.status).toBe(200)

      /* Valid admin rotation + token without role/exp fallback branches */
      const { SignJWT } = await import('jose')
      const rolelessAdminRef = await new SignJWT({ type: 'refresh' })
         .setProtectedHeader({ alg: 'HS256' })
         .setIssuer(JWT_ISSUER)
         .setAudience(JWT_AUDIENCE)
         .setSubject('owner-1')
         .setJti('admin-ref-no-exp')
         .sign(
            Uint8Array.from(
               new TextEncoder().encode(process.env.JWT_SECRET_KEY)
            )
         )
      await registerRefreshToken(
         'admin-ref-no-exp',
         { sub: 'owner-1', role: 'admin' },
         600
      )
      prismaMock.userRole.count.mockResolvedValueOnce(1)
      const okAdmin = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: { cookie: `${ADMIN_REFRESH_COOKIE}=${rolelessAdminRef}` },
         })
      )
      expect(okAdmin.status).toBe(200)
   })

   it('refreshes the customer session when the browser also holds an admin one', async () => {
      /* An operator browsing the shop in the same browser used to refresh the
         admin session on every attempt, so the customer session expired after
         60 minutes. The presented access cookie decides. */
      const userRefresh = await signJWT(
         { sub: 'u-both', role: 'user', type: 'refresh' },
         { exp: '7d', jti: 'both-user' }
      )
      const adminRefresh = await signJWT(
         { sub: 'owner-both', role: 'admin', type: 'refresh' },
         { exp: '7d', jti: 'both-admin' }
      )
      await registerRefreshToken(
         'both-user',
         { sub: 'u-both', role: 'user' },
         600
      )
      await registerRefreshToken(
         'both-admin',
         { sub: 'owner-both', role: 'admin' },
         600
      )
      prismaMock.user.findUnique.mockResolvedValueOnce({
         id: 'u-both',
         isBanned: false,
      })

      const response = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: {
               cookie: [
                  `${ADMIN_REFRESH_COOKIE}=${adminRefresh}`,
                  `${USER_REFRESH_COOKIE}=${userRefresh}`,
                  /* The storefront access token is gone; the admin one is not. */
                  'admin-token=still-valid',
               ].join('; '),
            },
         })
      )

      expect(response.status).toBe(200)
      /* The customer's cookie pair was rotated, not the admin's. */
      const cookies = response.headers.getSetCookie().join('\n')
      expect(cookies).toContain('token=')
      expect(cookies).not.toContain('admin-token=')
      expect(prismaMock.user.findUnique).toHaveBeenCalledWith(
         expect.objectContaining({ where: { id: 'u-both' } })
      )
   })

   it('refreshes the admin session when only the admin access token expired', async () => {
      const userRefresh = await signJWT(
         { sub: 'u-both', role: 'user', type: 'refresh' },
         { exp: '7d', jti: 'both-user-2' }
      )
      const adminRefresh = await signJWT(
         { sub: 'owner-both', role: 'admin', type: 'refresh' },
         { exp: '7d', jti: 'both-admin-2' }
      )
      await registerRefreshToken(
         'both-admin-2',
         { sub: 'owner-both', role: 'admin' },
         600
      )
      prismaMock.userRole.count.mockResolvedValueOnce(1)

      const response = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: {
               cookie: [
                  `${ADMIN_REFRESH_COOKIE}=${adminRefresh}`,
                  `${USER_REFRESH_COOKIE}=${userRefresh}`,
                  'token=still-valid',
               ].join('; '),
            },
         })
      )

      expect(response.status).toBe(200)
      expect(prismaMock.userRole.count).toHaveBeenCalled()
   })

   it('falls back to the customer cookie when neither access cookie is present', async () => {
      const userRefresh = await signJWT(
         { sub: 'u-both', role: 'user', type: 'refresh' },
         { exp: '7d', jti: 'both-user-3' }
      )
      const adminRefresh = await signJWT(
         { sub: 'owner-both', role: 'admin', type: 'refresh' },
         { exp: '7d', jti: 'both-admin-3' }
      )
      /* Both cookies are registered: only the *preference* is under test, so
         the candidate must be the customer one and it must rotate.
         Dual-refresh-cookie states are rare; the storefront session is the one
         a shopper loses first. The admin panel still refreshes whenever its own
         access cookie is the missing one (previous test). */
      await registerRefreshToken(
         'both-admin-3',
         { sub: 'owner-both', role: 'admin' },
         600
      )
      await registerRefreshToken(
         'both-user-3',
         { sub: 'u-both', role: 'user' },
         600
      )
      prismaMock.user.findUnique.mockResolvedValueOnce({
         id: 'u-both',
         isBanned: false,
      })

      const response = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: {
               cookie: [
                  `${ADMIN_REFRESH_COOKIE}=${adminRefresh}`,
                  `${USER_REFRESH_COOKIE}=${userRefresh}`,
               ].join('; '),
            },
         })
      )

      expect(response.status).toBe(200)
      /* The customer cookie won: it is the one that got refreshed, so the
         admin-role lookup must not have run. Two contradictory assertions lived
         here before — `findUnique` both "not called" and "called" — so the test
         passed or failed on ordering rather than on behaviour. */
      expect(prismaMock.userRole.count).not.toHaveBeenCalled()
      expect(prismaMock.user.findUnique).toHaveBeenCalled()
   })

   it('answers 503 and keeps the cookies when the session store is unreachable', async () => {
      /* A Redis blip must not log anyone out: the refresh token is still valid,
         it simply cannot be checked. 503 with no Set-Cookie is the contract. */
      const sessionStore = await import('@/lib/session-store')
      const refresh = await signJWT(
         { sub: 'u-outage', role: 'user', type: 'refresh' },
         { exp: '7d', jti: 'outage-jti' }
      )
      const spy = vi
         .spyOn(sessionStore, 'isSessionRevoked')
         .mockRejectedValue(new Error('redis down'))

      const response = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: { cookie: `${USER_REFRESH_COOKIE}=${refresh}` },
         })
      )
      spy.mockRestore()

      expect(response.status).toBe(503)
      await expect(response.json()).resolves.toMatchObject({
         message: 'SESSION_STORE_UNAVAILABLE',
      })
      expect(response.headers.getSetCookie()).toEqual([])
   })

   it('rate limits excessive refresh attempts per IP', async () => {
      for (let i = 0; i < 20; i += 1) {
         await refreshPOST(
            new NextRequest('http://localhost/api/auth/refresh', {
               method: 'POST',
               headers: { 'x-real-ip': '198.51.100.55' },
            })
         )
      }
      const blocked = await refreshPOST(
         new NextRequest('http://localhost/api/auth/refresh', {
            method: 'POST',
            headers: { 'x-real-ip': '198.51.100.55' },
         })
      )
      expect(blocked.status).toBe(429)
   })
})

describe('POST /api/admin/uploads/sign', () => {
   it('requires admin role, validates input, checks Cloudinary config, signs uploads, and rate-limits', async () => {
      /* No admin role header: 403, same as every other admin route. */
      await expect(statusOf(uploadSignPOST(json({}, USER)))).resolves.toBe(403)

      /* Malformed JSON / invalid schema */
      const badBody = await uploadSignPOST(
         new Request('http://localhost/api/admin/uploads/sign', {
            method: 'POST',
            headers: {
               'content-type': 'application/json',
               ...ADMIN,
            },
            body: '{bad',
         })
      )
      expect(badBody.status).toBe(400)

      /* Missing Cloudinary credentials -> 503 */
      vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', '')
      const missingCreds = await uploadSignPOST(
         json({ paramsToSign: { timestamp: 1_700_000_000 } }, ADMIN)
      )
      expect(missingCreds.status).toBe(503)

      /* Unexpected error -> 500 */
      const badReq = {
         headers: new Headers(ADMIN),
         json: () => Promise.reject(new Error('stream aborted')),
      } as unknown as Request
      await expect(statusOf(uploadSignPOST(badReq))).resolves.toBe(500)

      /* Valid signing */
      vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'shop-cloud')
      vi.stubEnv('CLOUDINARY_API_KEY', 'k1')
      vi.stubEnv('CLOUDINARY_API_SECRET', 's1')
      const signed = await uploadSignPOST(
         json({ paramsToSign: { timestamp: 1_700_000_000 } }, ADMIN)
      )
      expect(signed.status).toBe(200)
      await expect(signed.json()).resolves.toMatchObject({
         cloudName: 'shop-cloud',
         apiKey: 'k1',
         folder: 'avalunashop',
      })

      /* Rate limit after 60 requests in window */
      for (let i = 0; i < 57; i += 1) {
         await uploadSignPOST(json({}, ADMIN))
      }
      await expect(statusOf(uploadSignPOST(json({}, ADMIN)))).resolves.toBe(429)
   })
})

/* Two probes from distinct addresses: the health bucket is per-IP and shared
   across this file. */
const healthProbe = (ip: string) =>
   healthGET(
      new Request('http://localhost/api/health', {
         headers: { 'x-real-ip': ip },
      })
   )

describe('health rate limit, admin user session revocation, and banned-user guards', () => {
   it('rate limits GET /api/health when a Request is passed', async () => {
      prismaMock.$queryRaw.mockResolvedValue([{ '?column?': 1 }])
      for (let i = 0; i < 60; i += 1) {
         const res = await healthGET(
            new Request('http://localhost/api/health', {
               headers: { 'x-real-ip': '198.51.100.12' },
            })
         )
         expect(res.status).toBe(200)
      }
      const blocked = await healthGET(
         new Request('http://localhost/api/health', {
            headers: { 'x-real-ip': '198.51.100.12' },
         })
      )
      expect(blocked.status).toBe(429)
   })

   it('tells a monitor which session store the deployment actually uses', async () => {
      prismaMock.$queryRaw.mockResolvedValue([{ '?column?': 1 }])

      delete process.env.UPSTASH_REDIS_REST_URL
      delete process.env.UPSTASH_REDIS_REST_TOKEN
      const memory = await healthProbe('198.51.100.13')
      expect(memory.status).toBe(200)
      await expect(memory.json()).resolves.toMatchObject({
         status: 'success',
         database: 'reachable',
         sessionStore: 'per-instance',
      })

      vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://upstash.example')
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'tok')
      const shared = await healthProbe('198.51.100.14')
      await expect(shared.json()).resolves.toMatchObject({
         sessionStore: 'shared',
      })
   })

   it('revokes active user sessions when an admin bans or deletes a user', async () => {
      /* The gate reads `User` first now, so a bare `mockResolvedValueOnce`
         would be consumed by it and the route body would see the default. */
      mockUserReads(prismaMock, {
         id: 'u-target',
         email: 'old@example.com',
         phone: '09120000000',
         isBanned: false,
      })
      prismaMock.user.update.mockResolvedValueOnce({
         id: 'u-target',
         isBanned: true,
      })

      const patchRes = await adminUserPATCH(
         json({ isBanned: true }, ADMIN),
         call({ userId: 'u-target' })
      )
      expect(patchRes.status).toBe(200)
      await expect(
         isSessionRevoked({
            sub: 'u-target',
            role: 'user',
            iat: Math.floor(Date.now() / 1000),
         })
      ).resolves.toBe(true)

      /* The delete path re-reads the same user; `mockUserReads` in beforeEach
         already answers that read, and a `mockResolvedValueOnce` queued here
         would be consumed by the *gate* on the next call instead. */
      mockUserReads(prismaMock, {
         id: 'u-delete',
         _count: { orders: 0, payments: 0 },
      })
      prismaMock.user.delete.mockResolvedValueOnce({ id: 'u-delete' })
      const delRes = await adminUserDELETE(
         new Request('http://localhost', { headers: ADMIN }),
         call({ userId: 'u-delete' })
      )
      expect(delRes.status).toBe(200)
      await expect(
         isSessionRevoked({
            sub: 'u-delete',
            role: 'user',
            iat: Math.floor(Date.now() / 1000),
         })
      ).resolves.toBe(true)
   })

   it('blocks banned users across cart, orders, tabapay, refund, and reviews routes, and rate-limits orders/tabapay', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isBanned: true })

      await expect(
         statusOf(cartPOST(json({ productId: 'p1', count: 1 }, USER)))
      ).resolves.toBe(403)
      await expect(
         statusOf(ordersPOST(json({ addressId: 'ad1' }, USER)))
      ).resolves.toBe(403)
      await expect(
         statusOf(tabapayPOST(json({ orderId: 'ord1' }, USER)))
      ).resolves.toBe(403)
      await expect(
         statusOf(
            refundPOST(
               json({ reason: 'broken item' }, USER),
               call({ orderId: 'ord1' })
            )
         )
      ).resolves.toBe(403)
      await expect(
         statusOf(
            reviewsPOST(
               json({ text: 'nice', rating: 5 }, USER),
               call({ productId: 'p1' })
            )
         )
      ).resolves.toBe(403)
      await expect(
         statusOf(
            reviewsDELETE(
               new Request('http://localhost/api/products/p1/reviews', {
                  method: 'DELETE',
                  headers: USER,
               }),
               call({ productId: 'p1' })
            )
         )
      ).resolves.toBe(403)

      /* Exhaust CHECKOUT_POLICY (10/min) on ordersPOST and tabapayPOST */
      for (let i = 0; i < 9; i += 1) {
         await ordersPOST(json({ addressId: 'ad1' }, USER))
      }
      await expect(
         statusOf(ordersPOST(json({ addressId: 'ad1' }, USER)))
      ).resolves.toBe(429)

      for (let i = 0; i < 9; i += 1) {
         await tabapayPOST(json({ orderId: 'ord1' }, USER))
      }
      await expect(
         statusOf(tabapayPOST(json({ orderId: 'ord1' }, USER)))
      ).resolves.toBe(429)
   })
})
