import { randomBytes } from 'node:crypto'

/**
 * Unsubscribe links are the one credential the app hands out in an email, so
 * they are generated from the CSPRNG, not derived from the user row.
 *
 * The Prisma column still defaults to `cuid()` for rows created before this
 * existed; `rotateUnsubscribeToken` (used when an account is created or when a
 * link is re-issued) writes a value in this format, and the route only accepts
 * this format. A cuid is therefore useless as a guess: it is rejected before it
 * reaches a query.
 */
export const UNSUBSCRIBE_TOKEN_BYTES = 32
export const UNSUBSCRIBE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export function generateUnsubscribeToken(): string {
   return randomBytes(UNSUBSCRIBE_TOKEN_BYTES).toString('base64url')
}
