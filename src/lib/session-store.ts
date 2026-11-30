import { type SessionRole } from '@/lib/jwt'
import { Redis } from '@upstash/redis'

/**
 * Server-side session lifecycle store (revocation blocklist + refresh-token
 * single-use rotation with reuse detection).
 *
 * Uses Upstash Redis in multi-instance production and bounded process memory
 * when Redis is unconfigured in local/test environments.
 */

export interface SessionStateBackend {
   set(key: string, value: string, ttlSeconds: number): Promise<void>
   get(key: string): Promise<string | null>
   consumeOnce(key: string): Promise<string | null>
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
const MEMORY_STORE_KEY = Symbol.for('avaluashop.session.memoryEntries')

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
   }
}

export interface SessionRedisLike {
   set: (key: string, value: string, opts?: { ex?: number }) => Promise<unknown>
   get: (key: string) => Promise<unknown>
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
   }
}

let activeBackend: SessionStateBackend | undefined

function backend(): SessionStateBackend {
   if (activeBackend) return activeBackend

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
 * Single-use refresh consumption with reuse detection:
 * - `'valid'`: active refresh token consumed once and marked used.
 * - `'reused'`: an already-rotated refresh token was replayed; all sessions for
 *   the subject are immediately revoked.
 * - `'invalid'`: unknown or expired refresh token.
 */
export async function consumeRefreshToken(
   jti: string,
   owner: { sub: string; role: SessionRole },
   remainingTtlSeconds: number
): Promise<'valid' | 'reused' | 'invalid'> {
   const active = await backend().consumeOnce(`sess:refresh:active:${jti}`)
   if (active === `${owner.role}:${owner.sub}`) {
      await backend().set(
         `sess:refresh:used:${jti}`,
         `${owner.role}:${owner.sub}`,
         Math.max(60, remainingTtlSeconds)
      )
      return 'valid'
   }

   const previouslyUsed = await backend().get(`sess:refresh:used:${jti}`)
   if (previouslyUsed !== null) {
      await revokeSubjectSessions(owner.role, owner.sub)
      return 'reused'
   }

   return 'invalid'
}

/** Resets cached backend state between isolated unit tests. */
export function resetSessionStoreForTests(): void {
   activeBackend = undefined
   sharedMemoryEntries().clear()
}
