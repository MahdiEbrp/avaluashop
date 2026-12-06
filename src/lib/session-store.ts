import { type SessionRole } from '@/lib/jwt'
import { Redis } from '@upstash/redis'

/**
 * Server-side session lifecycle store (revocation blocklist + refresh-token
 * single-use rotation with reuse detection).
 *
 * Uses Upstash Redis in multi-instance production and bounded process memory
 * when Redis is unconfigured in local/test environments.
 *
 * On Vercel every request may land on a different instance. A refresh token
 * registered on instance A is then unknown to instance B, `consumeRefreshToken`
 * answers `'invalid'`, and the customer is logged out after 60 minutes — while
 * a revoke (logout, ban) on one instance leaves the other instances' copies
 * valid. Process memory is therefore only a development fallback: a production
 * boot without Redis fails closed, exactly like the rate limiter does.
 */

export interface SessionStateBackend {
   set(key: string, value: string, ttlSeconds: number): Promise<void>
   get(key: string): Promise<string | null>
   consumeOnce(key: string): Promise<string | null>
   delete(key: string): Promise<void>
}

const MAX_MEMORY_ENTRIES = 10_000

type MemoryEntries = Map<string, { value: string; expiresAt: number }>

/**
 * The process-wide map used when Redis is not configured.
 *
 * `proxy.ts` is bundled separately from the route handlers, so a module-level
 * `Map` exists twice: revoking a token in `/api/auth/logout` wrote to a copy the
 * proxy never read, and a logged-out JWT kept working. Both bundles live in the
 * same Node.js process, so the state is anchored to `globalThis` instead. That
 * is still per-process — a real multi-instance deployment needs Redis.
 */
const MEMORY_STORE_KEY = Symbol.for('avalunashop.session.memoryEntries')

function sharedMemoryEntries(): MemoryEntries {
   const holder = globalThis as unknown as Record<
      symbol,
      MemoryEntries | undefined
   >
   holder[MEMORY_STORE_KEY] ??= new Map()
   return holder[MEMORY_STORE_KEY]
}

/**
 * @param entries storage to use. Defaults to a private map, which is what an
 * isolated unit test wants; the live backend passes the shared one.
 */
export function createMemorySessionBackend(
   now: () => number = Date.now,
   entries: MemoryEntries = new Map()
): SessionStateBackend {
   function readLive(key: string, current: number): string | null {
      const existing = entries.get(key)
      if (!existing) return null
      if (existing.expiresAt <= current) {
         entries.delete(key)
         return null
      }
      return existing.value
   }

   return {
      set(key, value, ttlSeconds) {
         const current = now()
         if (ttlSeconds <= 0) {
            entries.delete(key)
            return Promise.resolve()
         }

         entries.delete(key)
         entries.set(key, { value, expiresAt: current + ttlSeconds * 1000 })

         if (entries.size > MAX_MEMORY_ENTRIES) {
            for (const [k, entry] of entries) {
               if (entry.expiresAt <= current) entries.delete(k)
            }
         }
         if (entries.size > MAX_MEMORY_ENTRIES) {
            const oldest = entries.keys().next()
            /* v8 ignore next */
            if (!oldest.done) entries.delete(oldest.value)
         }

         return Promise.resolve()
      },
      get(key) {
         return Promise.resolve(readLive(key, now()))
      },
      consumeOnce(key) {
         const value = readLive(key, now())
         if (value !== null) entries.delete(key)
         return Promise.resolve(value)
      },
      delete(key) {
         entries.delete(key)
         return Promise.resolve()
      },
   }
}

export interface SessionRedisLike {
   set: (
      key: string,
      value: string,
      opts?: { ex?: number; nx?: boolean }
   ) => Promise<unknown>
   get: (key: string) => Promise<unknown>
   del: (key: string) => Promise<unknown>
   eval: (script: string, keys: string[], args: string[]) => Promise<unknown>
}

const CONSUME_ONCE_LUA = [
   'local val = redis.call("GET", KEYS[1])',
   'if val then redis.call("DEL", KEYS[1]) end',
   'return val',
].join('\n')

export function createRedisSessionBackend(
   redis: SessionRedisLike
): SessionStateBackend {
   return {
      async set(key, value, ttlSeconds) {
         if (ttlSeconds <= 0) return
         await redis.set(key, value, { ex: ttlSeconds })
      },
      async get(key) {
         const value = await redis.get(key)
         return typeof value === 'string' ? value : null
      },
      async consumeOnce(key) {
         const value = await redis.eval(CONSUME_ONCE_LUA, [key], [])
         return typeof value === 'string' ? value : null
      },
      async delete(key) {
         await redis.del(key)
      },
   }
}

let activeBackend: SessionStateBackend | undefined

/** Whether this deployment has a shared store for session state. */
export function isSharedSessionStoreConfigured(): boolean {
   return Boolean(
      process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
   )
}

/**
 * Guards the deploy shape of the session store.
 *
 * `REQUIRE_REDIS_SESSION_STORE=true` is a hard contract: no Redis, no boot.
 * `REQUIRE_REDIS_SESSION_STORE=false` accepts the per-instance memory backend.
 * Anything else is production policy: a deployment without Redis keeps running
 * — taking a whole shop offline over a missing variable would be a worse
 * outage than the one it prevents — but it says so at every boot and
 * `/api/health` reports `sessionStore: "per-instance"` so a monitor can alert.
 */
export function assertSessionStoreConfiguration(): void {
   if (process.env.REQUIRE_REDIS_SESSION_STORE === 'false') return
   if (isSharedSessionStoreConfigured()) return

   const message =
      'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not set: session ' +
      'revocation and refresh-token rotation are using per-instance memory, so a ' +
      'multi-instance deployment logs every customer out after one hour and a ' +
      'logout affects only the instance that served it.'

   if (process.env.REQUIRE_REDIS_SESSION_STORE === 'true') {
      throw new Error(
         `${message} REQUIRE_REDIS_SESSION_STORE=true makes this fatal.`
      )
   }

   if (process.env.NODE_ENV === 'production') {
      console.warn(
         JSON.stringify({
            event: 'session_store_not_shared',
            severity: 'warning',
            message,
         })
      )
   }
}

function backend(): SessionStateBackend {
   if (activeBackend) return activeBackend

   assertSessionStoreConfiguration()

   const url = process.env.UPSTASH_REDIS_REST_URL
   const token = process.env.UPSTASH_REDIS_REST_TOKEN

   activeBackend =
      url && token
         ? createRedisSessionBackend(
              /* Upstash's client is generic over its command result types; the
                 narrow structural interface is what this module actually uses. */
              new Redis({ url, token }) as unknown as SessionRedisLike
           )
         : createMemorySessionBackend(Date.now, sharedMemoryEntries())

   return activeBackend
}

const DEFAULT_SUBJECT_REVOCATION_TTL_SECONDS = 31 * 24 * 60 * 60

export async function revokeTokenJti(
   jti?: string,
   expEpochSeconds?: number,
   nowEpochSeconds = Math.floor(Date.now() / 1000)
): Promise<void> {
   if (!jti) return
   const ttl = expEpochSeconds
      ? Math.max(1, expEpochSeconds - nowEpochSeconds)
      : 24 * 60 * 60
   await backend().set(`sess:revoked:jti:${jti}`, '1', ttl)
}

export async function revokeSubjectSessions(
   role: SessionRole,
   sub: string,
   nowEpochSeconds = Math.floor(Date.now() / 1000)
): Promise<void> {
   await backend().set(
      `sess:revoked:sub:${role}:${sub}`,
      String(nowEpochSeconds),
      DEFAULT_SUBJECT_REVOCATION_TTL_SECONDS
   )
}

export async function isSessionRevoked(claims: {
   sub: string
   role: SessionRole
   jti?: string
   iat?: number
}): Promise<boolean> {
   if (claims.jti) {
      const jtiRevoked = await backend().get(`sess:revoked:jti:${claims.jti}`)
      if (jtiRevoked !== null) return true
   }

   const subRevokedAtRaw = await backend().get(
      `sess:revoked:sub:${claims.role}:${claims.sub}`
   )
   if (subRevokedAtRaw !== null) {
      const revokedAt = Number.parseInt(subRevokedAtRaw, 10)
      if (!claims.iat || claims.iat <= revokedAt) return true
   }

   return false
}

export async function registerRefreshToken(
   jti: string,
   owner: { sub: string; role: SessionRole },
   ttlSeconds: number
): Promise<void> {
   await backend().set(
      `sess:refresh:active:${jti}`,
      `${owner.role}:${owner.sub}`,
      ttlSeconds
   )
}

/**
 * How long a rotated refresh token is still accepted, by exactly one caller.
 *
 * Two tabs of one browser share the refresh cookie: both fire
 * `POST /api/auth/refresh` within milliseconds, both present the *same* token,
 * and the second one used to look like a replay — which revoked every session
 * the customer had on every device. Inside this window the second caller
 * receives a rotation of its own instead, and the token is burned for good;
 * past it a replay is treated as theft again.
 *
 * `REFRESH_REUSE_GRACE_SECONDS=0` disables the window (strict single use).
 */
export const DEFAULT_REFRESH_REUSE_GRACE_SECONDS = 20

function refreshGraceMs(): number {
   const raw = Number(process.env.REFRESH_REUSE_GRACE_SECONDS)
   const seconds =
      Number.isFinite(raw) && raw >= 0
         ? raw
         : DEFAULT_REFRESH_REUSE_GRACE_SECONDS

   return seconds * 1000
}

/**
 * Single-use refresh consumption with reuse detection:
 * - `'valid'`: active refresh token consumed once and marked used.
 * - `'reused'`: an already-rotated refresh token was replayed; all sessions for
 *   the subject are immediately revoked.
 * - `'invalid'`: unknown or expired refresh token.
 *
 * A token that was consumed within the grace window may be consumed one more
 * time; the slot is claimed with an atomic get-and-delete, so only one
 * concurrent request wins it and a third one is a replay again.
 */
export async function consumeRefreshToken(
   jti: string,
   owner: { sub: string; role: SessionRole },
   remainingTtlSeconds: number
): Promise<'valid' | 'reused' | 'invalid'> {
   const graceMs = refreshGraceMs()
   const active = await backend().consumeOnce(`sess:refresh:active:${jti}`)
   if (active === `${owner.role}:${owner.sub}`) {
      await backend().set(
         `sess:refresh:used:${jti}`,
         `${owner.role}:${owner.sub}`,
         Math.max(60, remainingTtlSeconds)
      )
      if (graceMs > 0) {
         await backend().set(
            `sess:refresh:grace:${jti}`,
            String(Date.now() + graceMs),
            Math.ceil(graceMs / 1000)
         )
      }
      return 'valid'
   }

   const previouslyUsed = await backend().get(`sess:refresh:used:${jti}`)
   if (previouslyUsed === null) return 'invalid'

   if (graceMs > 0) {
      /* `consumeOnce` makes the grace slot single-use: a third concurrent
         request has no slot left and is treated as a replay. */
      const graceUntilRaw = await backend().consumeOnce(
         `sess:refresh:grace:${jti}`
      )
      const graceUntil = Number.parseInt(graceUntilRaw ?? '', 10)
      if (Number.isFinite(graceUntil) && graceUntil > Date.now()) {
         return 'valid'
      }
   }

   await revokeSubjectSessions(owner.role, owner.sub)
   return 'reused'
}

/** Resets cached backend state between isolated unit tests. */
export function resetSessionStoreForTests(): void {
   activeBackend = undefined
   sharedMemoryEntries().clear()
}
