import { getErrorResponse } from '@/lib/utils'
import { NextRequest, NextResponse } from 'next/server'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function parseOrigin(raw: string | null | undefined): string | null {
   if (!raw) return null
   try {
      return new URL(raw).origin
   } catch {
      return null
   }
}

export function allowedOrigins(req: NextRequest): Set<string> {
   const origins = new Set<string>([req.nextUrl.origin])

   for (const candidate of [
      process.env.APP_URL,
      process.env.NEXT_PUBLIC_APP_URL,
      process.env.NEXT_PUBLIC_URL,
   ]) {
      const parsed = parseOrigin(candidate)
      if (parsed) origins.add(parsed)
   }

   return origins
}

function hasAcceptableContentType(req: NextRequest): boolean {
   const contentType = req.headers.get('content-type')

   /* Empty-body DELETE/POST calls (such as DELETE /api/admin/brands/[id] or
      POST /api/auth/logout) carry no form payload; any non-JSON media type
      like application/x-www-form-urlencoded, multipart/form-data, or
      text/plain is rejected so HTML <form> CSRF cannot reach JSON handlers. */
   if (!contentType) {
      const contentLength = req.headers.get('content-length')
      return (
         req.method === 'DELETE' ||
         contentLength === '0' ||
         contentLength === null
      )
   }

   return contentType.toLowerCase().startsWith('application/json')
}

/**
 * Enforces multi-layer CSRF protection for cookie-authenticated state-changing
 * API requests:
 * 1. Blocks cross-site Fetch Metadata (`Sec-Fetch-Site: cross-site`) and
 *    blocks sibling-subdomain `same-site` requests without a matching `Origin`.
 * 2. Verifies `Origin` (or `Referer` fallback) against the application's exact
 *    allowed origin set.
 * 3. Rejects HTML-form simple-request `Content-Type` values (`text/plain`,
 *    `application/x-www-form-urlencoded`, `multipart/form-data`).
 */
export function verifyCsrf(req: NextRequest): NextResponse | null {
   if (!MUTATING_METHODS.has(req.method.toUpperCase())) return null

   const secFetchSite = req.headers.get('sec-fetch-site')?.toLowerCase()
   if (secFetchSite === 'cross-site') {
      return getErrorResponse(403, 'CSRF CROSS SITE BLOCKED')
   }

   const allowed = allowedOrigins(req)
   const originHeader = req.headers.get('origin')
   const refererHeader = req.headers.get('referer')

   if (originHeader !== null) {
      const parsedOrigin = parseOrigin(originHeader)
      if (!parsedOrigin || !allowed.has(parsedOrigin)) {
         return getErrorResponse(403, 'CSRF ORIGIN MISMATCH')
      }
   } else if (refererHeader !== null) {
      const parsedReferer = parseOrigin(refererHeader)
      if (!parsedReferer || !allowed.has(parsedReferer)) {
         return getErrorResponse(403, 'CSRF ORIGIN MISMATCH')
      }
   } else if (secFetchSite === 'same-site') {
      return getErrorResponse(403, 'CSRF ORIGIN REQUIRED')
   }

   if (!hasAcceptableContentType(req)) {
      return getErrorResponse(415, 'UNSUPPORTED MEDIA TYPE')
   }

   return null
}
