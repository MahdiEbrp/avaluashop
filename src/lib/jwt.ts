import { SignJWT, jwtVerify } from 'jose'

/**
 * Who a session belongs to. A storefront session is a `user`; the admin panel
 * issues `admin`. `sub` alone cannot tell them apart (a `User` id and an
 * `Owner` id are both cuids), so the role travels inside the signed token.
 */
export type SessionRole = 'user' | 'admin'
export type TokenType = 'access' | 'refresh'

export interface SessionPayload {
   sub: string
   role: SessionRole
   type?: TokenType
}

export interface VerifiedSessionClaims {
   sub: string
   role?: SessionRole
   type?: TokenType
   jti?: string
   iat?: number
   exp?: number
   iss?: string
   aud?: string | string[]
}

export const JWT_ALGORITHM = 'HS256'
export const JWT_ISSUER = 'avalunashop'
export const JWT_AUDIENCE = 'avalunashop'
export const JWT_MIN_SECRET_LENGTH = 32

function encodeSecret(raw: string | undefined, envName: string): Uint8Array {
   if (!raw || raw.length < JWT_MIN_SECRET_LENGTH) {
      throw new Error(
         `${envName} must be set to at least ${JWT_MIN_SECRET_LENGTH} characters`
      )
   }

   return Uint8Array.from(new TextEncoder().encode(raw))
}

/** Fails closed: a missing or short secret must never sign or accept a token. */
export function jwtSecret(): Uint8Array {
   return encodeSecret(process.env.JWT_SECRET_KEY, 'JWT_SECRET_KEY')
}

/**
 * Returns the active signing secret and, when configured for zero-downtime key
 * rotation, the previous secret (`JWT_SECRET_KEY_PREVIOUS`).
 */
export function jwtVerificationSecrets(): Uint8Array[] {
   const primary = jwtSecret()
   const previousRaw = process.env.JWT_SECRET_KEY_PREVIOUS
   if (!previousRaw) return [primary]

   return [primary, encodeSecret(previousRaw, 'JWT_SECRET_KEY_PREVIOUS')]
}

export const signJWT = async (
   payload: SessionPayload,
   options: { exp: string; jti?: string }
) =>
   await new SignJWT({
      role: payload.role,
      type: payload.type ?? 'access',
   })
      .setProtectedHeader({ alg: JWT_ALGORITHM, kid: 'current' })
      .setIssuer(JWT_ISSUER)
      .setAudience(JWT_AUDIENCE)
      .setJti(options.jti ?? crypto.randomUUID())
      .setExpirationTime(options.exp)
      .setIssuedAt()
      .setSubject(payload.sub)
      .sign(jwtSecret())

export const verifyJWT = async <T = VerifiedSessionClaims>(
   token: string
): Promise<T> => {
   const secrets = jwtVerificationSecrets()
   let lastError: unknown

   for (const secret of secrets) {
      try {
         const { payload } = await jwtVerify(token, secret, {
            algorithms: [JWT_ALGORITHM],
            issuer: JWT_ISSUER,
            audience: JWT_AUDIENCE,
         })

         return payload as T
      } catch (error) {
         lastError = error
      }
   }

   /* An expired or forged cookie is a normal event — it is what every logged-out
      visitor with a stale cookie sends — not a server fault. Logging it at
      `error` per request buried the lines that do matter. The proxy turns the
      throw into a 401 and clears the cookie. */
   throw lastError
}
