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
      const owner = await prisma.owner.findUnique({
         where: { id: sub },
         select: { id: true },
      })
      return Boolean(owner)
   }

   const user = await prisma.user.findUnique({
      where: { id: sub },
      select: { id: true, isBanned: true },
   })
   return user !== null && !user.isBanned
}

export async function POST(req: NextRequest) {
   const ipVerdict = await consume(
      limitKey('auth-refresh', clientIp(req), 'refresh'),
      AUTH_VERIFY_IP_POLICY
   )
   if (!ipVerdict.allowed) return tooManyRequests(ipVerdict.retryAfterSeconds)

   const adminCookie = req.cookies.get(ADMIN_REFRESH_COOKIE)?.value
   const userCookie = req.cookies.get(USER_REFRESH_COOKIE)?.value
   const rawToken = adminCookie ?? userCookie
   const fallbackRole: SessionRole = adminCookie ? 'admin' : 'user'

   if (!rawToken) {
      return getErrorResponse(401, 'REFRESH TOKEN REQUIRED')
   }

   try {
      const claims = await verifyJWT(rawToken)
      const role: SessionRole = claims.role ?? fallbackRole

      if (!claims.sub || !claims.jti || claims.type !== 'refresh') {
         return clearRefreshCookies(role)
      }

      if (
         await isSessionRevoked({
            sub: claims.sub,
            role,
            jti: claims.jti,
            iat: claims.iat,
         })
      ) {
         return clearRefreshCookies(role)
      }

      const nowSeconds = Math.floor(Date.now() / 1000)
      const remainingTtl = claims.exp ? Math.max(60, claims.exp - nowSeconds) : 3600
      const rotationState = await consumeRefreshToken(
         claims.jti,
         { sub: claims.sub, role },
         remainingTtl
      )

      if (rotationState !== 'valid') {
         return clearRefreshCookies(role)
      }

      if (!(await accountStillActive(role, claims.sub))) {
         return clearRefreshCookies(role)
      }

      const lifetimeMinutes =
         role === 'admin' ? ADMIN_SESSION_MINUTES : USER_SESSION_MINUTES
      return await startSession({ sub: claims.sub, role }, lifetimeMinutes)
   } catch {
      return clearRefreshCookies(fallbackRole)
   }
}
