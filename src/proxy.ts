import { verifyCsrf } from '@/lib/csrf'
import { type SessionRole, verifyJWT } from '@/lib/jwt'
import {
   ADMIN_WRITE_POLICY,
   CHECKOUT_POLICY,
   HEALTH_POLICY,
   USER_WRITE_POLICY,
   clientIp,
   consume,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'
import {
   ADMIN_LOGGED_IN_COOKIE,
   ADMIN_TOKEN_COOKIE,
   USER_LOGGED_IN_COOKIE,
   USER_TOKEN_COOKIE,
} from '@/lib/session'
import { isSessionRevoked } from '@/lib/session-store'
import { getErrorResponse } from '@/lib/utils'
import { NextRequest, NextResponse } from 'next/server'

/**
 * Single proxy for the whole app (Next.js 16 renamed `middleware` to `proxy`).
 *
 * Enforces:
 *   1. CSRF protection (`Sec-Fetch-Site`, `Origin`/`Referer`, `Content-Type`) on
 *      all mutating `/api/**` routes except `CRON_SECRET`-authenticated `/api/internal/**`.
 *   2. Endpoint rate limiting for `/api/health` and authenticated mutations.
 *   3. JWT signature, audience/issuer, access-token type, role isolation, and
 *      real-time server-side revocation (`isSessionRevoked`).
 */

const PUBLIC_PREFIXES = ['/api/auth', '/api/admin/auth', '/api/internal']
const PUBLIC_PATHS = new Set([
   '/api/health',
   '/admin/login',
   '/api/payments/tabapay/callback',
])

/** Identity headers only this proxy may write. */
const IDENTITY_HEADERS = ['X-USER-ID', 'X-USER-ROLE'] as const
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function isUnder(pathname: string, prefix: string): boolean {
   return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

function isPublic(pathname: string, method: string): boolean {
   if (pathname === '/api/subscription/email' && method === 'DELETE') {
      return true
   }

   return (
      PUBLIC_PATHS.has(pathname) ||
      PUBLIC_PREFIXES.some((prefix) => isUnder(pathname, prefix))
   )
}

function withoutIdentityHeaders(headers: Headers): Headers {
   const clean = new Headers(headers)

   for (const name of IDENTITY_HEADERS) clean.delete(name)

   return clean
}

function resolveToken(req: NextRequest, isAdminScope: boolean): string | undefined {
   if (isAdminScope && req.cookies.has(ADMIN_TOKEN_COOKIE)) {
      return req.cookies.get(ADMIN_TOKEN_COOKIE)?.value
   }

   if (req.cookies.has(USER_TOKEN_COOKIE)) {
      return req.cookies.get(USER_TOKEN_COOKIE)?.value
   }

   const authHeader = req.headers.get('Authorization')
   if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7)
   }

   return undefined
}

async function checkMutationRateLimit(
   req: NextRequest,
   pathname: string,
   actorId: string,
   isAdminAPI: boolean
): Promise<NextResponse | null> {
   if (!MUTATING_METHODS.has(req.method.toUpperCase())) return null

   if (isAdminAPI) {
      const verdict = await consume(
         limitKey('admin-write', clientIp(req), actorId),
         ADMIN_WRITE_POLICY
      )
      return verdict.allowed ? null : tooManyRequests(verdict.retryAfterSeconds)
   }

   const isCheckout =
      isUnder(pathname, '/api/orders') || isUnder(pathname, '/api/payments')
   const policy = isCheckout ? CHECKOUT_POLICY : USER_WRITE_POLICY
   const scope = isCheckout ? 'checkout-write' : 'user-write'

   const verdict = await consume(
      limitKey(scope, clientIp(req), actorId),
      policy
   )
   return verdict.allowed ? null : tooManyRequests(verdict.retryAfterSeconds)
}

function clearBrokenSessionRedirect(
   req: NextRequest,
   loginPath: string,
   isAdminArea: boolean
): NextResponse {
   const redirect = NextResponse.redirect(new URL(loginPath, req.url))
   if (isAdminArea) {
      redirect.cookies.delete(ADMIN_TOKEN_COOKIE)
      redirect.cookies.delete(ADMIN_LOGGED_IN_COOKIE)
   }
   redirect.cookies.delete(USER_TOKEN_COOKIE)
   redirect.cookies.delete(USER_LOGGED_IN_COOKIE)
   return redirect
}

async function verifyActiveAccessSession(
   token: string
): Promise<{ sub: string; role: SessionRole }> {
   const { sub, role, type, jti, iat } = await verifyJWT(token)

   if (!sub || type === 'refresh') {
      throw new Error('Invalid token payload')
   }

   const resolvedRole: SessionRole = role ?? 'user'

   if (await isSessionRevoked({ sub, role: resolvedRole, jti, iat })) {
      throw new Error('Session has been revoked')
   }

   return { sub, role: resolvedRole }
}

async function handleApiPreflightGuards(
   req: NextRequest,
   pathname: string,
   isAPI: boolean,
   isInternalAPI: boolean
): Promise<NextResponse | null> {
   /* State-changing API requests (except CRON_SECRET-authenticated /api/internal/**)
      must pass Origin / Sec-Fetch-Site / Content-Type CSRF validation first. */
   if (isAPI && !isInternalAPI) {
      const csrfRejected = verifyCsrf(req)
      if (csrfRejected) return csrfRejected
   }

   if (pathname === '/api/health') {
      const verdict = await consume(
         limitKey('health', clientIp(req), 'probe'),
         HEALTH_POLICY
      )
      if (!verdict.allowed) return tooManyRequests(verdict.retryAfterSeconds)
   }

   return null
}

function unauthenticatedResponse(
   req: NextRequest,
   isAPI: boolean,
   loginPath: string,
   message: string
): NextResponse {
   if (isAPI) return getErrorResponse(401, message)
   return NextResponse.redirect(new URL(loginPath, req.url))
}

export async function proxy(req: NextRequest) {
   const { pathname } = req.nextUrl
   const method = req.method.toUpperCase()

   const isAdminArea = pathname.startsWith('/admin')
   const isAdminAPI = isUnder(pathname, '/api/admin')
   const isAPI = isUnder(pathname, '/api')
   const isInternalAPI = isUnder(pathname, '/api/internal')

   const preflightRejected = await handleApiPreflightGuards(
      req,
      pathname,
      isAPI,
      isInternalAPI
   )
   if (preflightRejected) return preflightRejected

   /* A public route must never see identity headers from the client, or a
      future handler that trusts `X-USER-ID` could be impersonated. */
   if (isPublic(pathname, method)) {
      return NextResponse.next({
         request: { headers: withoutIdentityHeaders(req.headers) },
      })
   }

   const isAdminScope = isAdminArea || isAdminAPI
   const loginPath = isAdminArea ? '/admin/login' : '/login'
   const token = resolveToken(req, isAdminScope)

   if (!token) {
      return unauthenticatedResponse(req, isAPI, loginPath, 'INVALID TOKEN')
   }

   try {
      const { sub, role: resolvedRole } = await verifyActiveAccessSession(token)

      /* Admin scope is a role check, not just "is signed in": a storefront
         session must never reach the admin API or the admin panel. The token
         stays valid for the storefront, so it is not cleared here. */
      if (isAdminScope && resolvedRole !== 'admin') {
         return unauthenticatedResponse(
            req,
            isAPI,
            loginPath,
            'ADMIN ROLE REQUIRED'
         )
      }

      if (isAPI) {
         const rateLimited = await checkMutationRateLimit(
            req,
            pathname,
            sub,
            isAdminAPI
         )
         if (rateLimited) return rateLimited
      }

      /* Identity comes from the verified token only, so both headers are
         overwritten rather than trusted from the client. */
      const requestHeaders = new Headers(req.headers)
      requestHeaders.set('X-USER-ID', sub)
      requestHeaders.set('X-USER-ROLE', resolvedRole)

      return NextResponse.next({ request: { headers: requestHeaders } })
   } catch {
      if (isAPI) return getErrorResponse(401, 'UNAUTHORIZED')

      return clearBrokenSessionRedirect(req, loginPath, isAdminArea)
   }
}

export const config = {
   matcher: ['/profile/:path*', '/admin/:path*', '/api/:path*'],
}
