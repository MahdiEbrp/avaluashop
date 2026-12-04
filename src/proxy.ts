import { verifyCsrf } from '@/lib/csrf'
import { type SessionRole, verifyJWT } from '@/lib/jwt'
import {
   ADMIN_WRITE_POLICY,
   CHECKOUT_POLICY,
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
import {
   isSessionInfrastructureError,
   withSessionStore,
} from '@/lib/session-errors'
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
/**
 * The install surface is public by necessity — there is no account to
 * authenticate with before the first administrator exists — and only that
 * surface: the two install endpoints and the wizard page. Every handler
 * re-checks the installation state on its own, so "public" here never means
 * "unauthenticated sensitive operation"; it means "a route whose own guard is
 * stronger than a token check".
 */
const PUBLIC_PATHS = new Set([
   '/api/health',
   '/admin/login',
   '/admin/login/reset-password',
   '/api/payments/tabapay/callback',
   '/install',
   '/api/install/status',
   '/api/install/test-email',
   '/api/install/complete',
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

function resolveToken(
   req: NextRequest,
   isAdminScope: boolean
): string | undefined {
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

   const isCheckout =
      isUnder(pathname, '/api/orders') || isUnder(pathname, '/api/payments')

   let policy = USER_WRITE_POLICY
   let scope = 'user-write'
   if (isAdminAPI) {
      policy = ADMIN_WRITE_POLICY
      scope = 'admin-write'
   } else if (isCheckout) {
      policy = CHECKOUT_POLICY
      scope = 'checkout-write'
   }

   const verdict = await withSessionStore('rate-limit', () =>
      consume(limitKey(scope, clientIp(req), actorId), policy)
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

/**
 * The session store (Redis) could not answer. Nothing about the caller's token
 * is known to be wrong, so nothing is deleted: a page gets a plain error page
 * and an API call gets a retryable 503, instead of a logout that would still be
 * in effect after the store came back.
 */
function sessionStoreUnavailable(
   req: NextRequest,
   isAPI: boolean
): NextResponse {
   if (isAPI) return getErrorResponse(503, 'SESSION_STORE_UNAVAILABLE')

   /* A self-contained page: it must not depend on the app router rendering
      while the session store is down, and it must not look like a logout. */
   const body =
      '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8">' +
      '<title>\u0645\u0648\u0642\u062A\u0627\u064B \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A</title>' +
      '<body style="font-family:sans-serif;padding:2rem;text-align:center">' +
      '<h1>\u0645\u0648\u0642\u062A\u0627\u064B \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A</h1>' +
      '<p>' +
      '\u0633\u0627\u0645\u0627\u0646\u0647 \u0646\u0634\u0633\u062A \u062F\u0631 \u062D\u0627\u0644 \u062D\u0627\u0636\u0631 \u067E\u0627\u0633\u062E \u0646\u0645\u06CC\u200C\u062F\u0647\u062F. ' +
      '\u0644\u0637\u0641\u0627\u064B \u0686\u0646\u062F \u0644\u062D\u0638\u0647 \u0628\u0639\u062F \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F.' +
      '</p></body></html>'

   return new NextResponse(body, {
      /* 503, not 401: the session may be perfectly valid. `Retry-After`
            keeps crawlers and monitors from hammering the store while it is
            down. */
      status: 503,
      headers: {
         'Content-Type': 'text/html; charset=utf-8',
         'Cache-Control': 'no-store',
         'Retry-After': '30',
      },
   })
}

async function verifyActiveAccessSession(
   token: string
): Promise<{ sub: string; role: SessionRole }> {
   /* Token verification failing is a session problem; the revocation lookup
      failing is an infrastructure problem. They are kept apart so the caller's
      `catch` can tell them apart. */
   const { sub, role, type, jti, iat } = await verifyJWT(token)

   if (!sub || type === 'refresh') {
      throw new Error('Invalid token payload')
   }

   const resolvedRole: SessionRole = role ?? 'user'
   const revoked = await withSessionStore('isSessionRevoked', () =>
      isSessionRevoked({ sub, role: resolvedRole, jti, iat })
   )

   if (revoked) {
      throw new Error('Session has been revoked')
   }

   return { sub, role: resolvedRole }
}

function handleApiPreflightGuards(
   req: NextRequest,
   isAPI: boolean,
   isInternalAPI: boolean
): NextResponse | null {
   /* State-changing API requests (except CRON_SECRET-authenticated /api/internal/**)
      must pass Origin / Sec-Fetch-Site / Content-Type CSRF validation first.

      `/api/health` is not limited here: it limits itself in its own handler, and
      counting the probe twice spent two buckets per request, so a monitor at
      60/min was cut off at 30/min. */
   if (isAPI && !isInternalAPI) {
      const csrfRejected = verifyCsrf(req)
      if (csrfRejected) return csrfRejected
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

   const preflightRejected = handleApiPreflightGuards(req, isAPI, isInternalAPI)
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
   } catch (error) {
      if (isSessionInfrastructureError(error)) {
         return sessionStoreUnavailable(req, isAPI)
      }

      if (isAPI) return getErrorResponse(401, 'UNAUTHORIZED')

      return clearBrokenSessionRedirect(req, loginPath, isAdminArea)
   }
}

export const config = {
   /* `/install` is matched so the identity headers are stripped there too: the
      wizard page itself does not trust `X-USER-*`, but a page that a future
      handler reads is one header away from doing so. */
   matcher: ['/profile/:path*', '/admin/:path*', '/api/:path*', '/install'],
}
