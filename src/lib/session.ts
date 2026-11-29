import {
   type SessionPayload,
   type SessionRole,
   signJWT,
   verifyJWT,
} from '@/lib/jwt'
import { registerRefreshToken, revokeTokenJti } from '@/lib/session-store'
import { NextResponse } from 'next/server'

/* Short-lived access tokens limit blast radius; rotating HttpOnly refresh
   cookies maintain seamless storefront (30d) and admin (8h) sessions. */
export const ACCESS_TOKEN_MINUTES = 60
export const USER_SESSION_MINUTES = 30 * 24 * 60
export const ADMIN_SESSION_MINUTES = 8 * 60

export const USER_TOKEN_COOKIE = 'token'
export const ADMIN_TOKEN_COOKIE = 'admin-token'
export const USER_REFRESH_COOKIE = 'refresh-token'
export const ADMIN_REFRESH_COOKIE = 'admin-refresh-token'
export const USER_LOGGED_IN_COOKIE = 'logged-in'
export const ADMIN_LOGGED_IN_COOKIE = 'admin-logged-in'

export function sessionCookieNames(role: SessionRole) {
   return role === 'admin'
      ? {
           access: ADMIN_TOKEN_COOKIE,
           refresh: ADMIN_REFRESH_COOKIE,
           loggedIn: ADMIN_LOGGED_IN_COOKIE,
           sameSite: 'strict' as const,
           refreshPath: '/api/auth/refresh',
        }
      : {
           access: USER_TOKEN_COOKIE,
           refresh: USER_REFRESH_COOKIE,
           loggedIn: USER_LOGGED_IN_COOKIE,
           sameSite: 'lax' as const,
           refreshPath: '/api/auth/refresh',
        }
}

/**
 * Signs an access + rotating refresh token pair and attaches hardened cookies.
 * The raw JWT is never returned in the JSON body, keeping it strictly HttpOnly.
 */
export async function startSession(
   payload: SessionPayload,
   lifetimeMinutes: number
): Promise<NextResponse> {
   const accessMinutes = Math.min(ACCESS_TOKEN_MINUTES, lifetimeMinutes)
   const accessMaxAge = accessMinutes * 60
   const refreshMaxAge = lifetimeMinutes * 60
   const refreshJti = crypto.randomUUID()

   const [accessToken, refreshToken] = await Promise.all([
      signJWT(
         { sub: payload.sub, role: payload.role, type: 'access' },
         { exp: `${accessMinutes}m` }
      ),
      signJWT(
         { sub: payload.sub, role: payload.role, type: 'refresh' },
         { exp: `${lifetimeMinutes}m`, jti: refreshJti }
      ),
   ])

   await registerRefreshToken(
      refreshJti,
      { sub: payload.sub, role: payload.role },
      refreshMaxAge
   )

   const names = sessionCookieNames(payload.role)
   const secure = process.env.NODE_ENV !== 'development'

   const response = NextResponse.json({ status: 'success' }, { status: 200 })

   response.cookies.set({
      name: names.access,
      value: accessToken,
      httpOnly: true,
      sameSite: names.sameSite,
      path: '/',
      secure,
      maxAge: accessMaxAge,
   })
   response.cookies.set({
      name: names.refresh,
      value: refreshToken,
      httpOnly: true,
      sameSite: names.sameSite,
      path: names.refreshPath,
      secure,
      maxAge: refreshMaxAge,
   })
   response.cookies.set({
      name: names.loggedIn,
      value: 'true',
      sameSite: names.sameSite,
      path: '/',
      secure,
      maxAge: refreshMaxAge,
   })

   return response
}

/** Revokes presented access/refresh JWTs in the server blocklist and clears cookies. */
export async function terminateSession(
   req: Request,
   role: SessionRole
): Promise<NextResponse> {
   const names = sessionCookieNames(role)
   const cookieHeader = req.headers.get('cookie') ?? ''
   const candidates = extractCookieValues(cookieHeader, [
      names.access,
      names.refresh,
      USER_TOKEN_COOKIE,
   ])

   for (const rawToken of candidates) {
      try {
         const claims = await verifyJWT(rawToken)
         await revokeTokenJti(claims.jti, claims.exp)
      } catch {
         /* Already expired or malformed tokens require no server blocklist entry. */
      }
   }

   const response = NextResponse.json({
      status: 'success',
      message: 'LOGGED_OUT',
   })

   response.cookies.delete(names.access)
   response.cookies.delete({ name: names.refresh, path: names.refreshPath })
   response.cookies.delete(names.loggedIn)

   return response
}

function extractCookieValues(
   cookieHeader: string,
   cookieNames: readonly string[]
): string[] {
   if (!cookieHeader) return []
   const wanted = new Set(cookieNames)
   const values: string[] = []

   for (const part of cookieHeader.split(';')) {
      const eq = part.indexOf('=')
      if (eq <= 0) continue
      const name = part.slice(0, eq).trim()
      const value = part.slice(eq + 1).trim()
      if (wanted.has(name) && value) values.push(value)
   }

   return values
}
