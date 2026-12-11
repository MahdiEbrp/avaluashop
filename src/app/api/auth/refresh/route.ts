import { isAdministrator } from '@/lib/admin-scope'
import { type SessionRole, verifyJWT } from '@/lib/jwt'
import prisma from '@/lib/prisma'
import {
   AUTH_VERIFY_IP_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import {
   ADMIN_REFRESH_COOKIE,
   ADMIN_SESSION_MINUTES,
   USER_REFRESH_COOKIE,
   USER_SESSION_MINUTES,
   sessionCookieNames,
   startSession,
} from '@/lib/session'
import {
   isSessionInfrastructureError,
   withSessionStore,
} from '@/lib/session-errors'
import { consumeRefreshToken, isSessionRevoked } from '@/lib/session-store'
import { getErrorResponse } from '@/lib/utils'
import { NextRequest, NextResponse } from 'next/server'

function clearRefreshCookies(role: SessionRole): NextResponse {
   const names = sessionCookieNames(role)
   const response = getErrorResponse(401, 'INVALID REFRESH TOKEN')
   response.cookies.delete(names.access)
   response.cookies.delete({ name: names.refresh, path: names.refreshPath })
   response.cookies.delete(names.loggedIn)
   return response
}

async function accountStillActive(
   role: SessionRole,
   sub: string
): Promise<boolean> {
   if (role === 'admin') {
      /* The subject has to still *be* an administrator: a demoted operator
         whose row survives must not be able to keep minting access tokens from
         an old refresh cookie. */
      return isAdministrator(sub)
   }

   const user = await prisma.user.findUnique({
      where: { id: sub },
      select: { id: true, isBanned: true },
   })
   return user !== null && !user.isBanned
}

/**
 * Which refresh cookie this request is for.
 *
 * The admin cookie used to win unconditionally, so an operator who was signed in
 * to the panel and also browsed the shop in the same browser could never refresh
 * their *customer* session: every refresh attempt rotated the admin one. The
 * presented access cookie disambiguates when both exist; the admin cookie is
 * only the fallback, because `/admin` is the rarer session.
 */
function chooseRefreshToken(req: NextRequest): {
   rawToken: string | undefined
   fallbackRole: SessionRole
} {
   const adminCookie = req.cookies.get(ADMIN_REFRESH_COOKIE)?.value
   const userCookie = req.cookies.get(USER_REFRESH_COOKIE)?.value

   if (adminCookie && userCookie) {
      const adminAccessPresent = req.cookies.has(
         sessionCookieNames('admin').access
      )
      const userAccessPresent = req.cookies.has(
         sessionCookieNames('user').access
      )

      /* The cookie whose access token is gone is the one that expired. */
      if (userAccessPresent && !adminAccessPresent) {
         return { rawToken: adminCookie, fallbackRole: 'admin' }
      }

      return { rawToken: userCookie, fallbackRole: 'user' }
   }

   if (adminCookie) return { rawToken: adminCookie, fallbackRole: 'admin' }

   return { rawToken: userCookie, fallbackRole: 'user' }
}

export async function POST(req: NextRequest) {
   const ipVerdict = await withSessionStore('refresh-rate-limit', () =>
      consume(
         limitKey('auth-refresh', clientIp(req), 'refresh'),
         AUTH_VERIFY_IP_POLICY
      )
   )
   if (!ipVerdict.allowed) return tooManyRequests(ipVerdict.retryAfterSeconds)

   const { rawToken, fallbackRole } = chooseRefreshToken(req)

   if (!rawToken) {
      return getErrorResponse(401, 'REFRESH TOKEN REQUIRED')
   }

   try {
      const claims = await verifyJWT(rawToken)
      const role: SessionRole = claims.role ?? fallbackRole

      const { sub, jti } = claims
      if (!sub || !jti || claims.type !== 'refresh') {
         return clearRefreshCookies(role)
      }

      const revoked = await withSessionStore('isSessionRevoked', () =>
         isSessionRevoked({ sub, role, jti, iat: claims.iat })
      )
      if (revoked) {
         return clearRefreshCookies(role)
      }

      const nowSeconds = Math.floor(Date.now() / 1000)
      const remainingTtl = claims.exp
         ? Math.max(60, claims.exp - nowSeconds)
         : 3600
      const rotationState = await withSessionStore('consumeRefreshToken', () =>
         consumeRefreshToken(jti, { sub, role }, remainingTtl)
      )

      if (rotationState !== 'valid') {
         return clearRefreshCookies(role)
      }

      if (!(await accountStillActive(role, sub))) {
         return clearRefreshCookies(role)
      }

      const lifetimeMinutes =
         role === 'admin' ? ADMIN_SESSION_MINUTES : USER_SESSION_MINUTES
      return await withSessionStore('startSession', () =>
         startSession({ sub, role }, lifetimeMinutes)
      )
   } catch (error) {
      /* A shared store that cannot answer is not a bad token: answer 503 and
         keep the cookies, so a Redis blip does not log the shop out. */
      if (isSessionInfrastructureError(error)) {
         return getErrorResponse(503, 'SESSION_STORE_UNAVAILABLE')
      }

      return clearRefreshCookies(fallbackRole)
   }
}
