import { Redis } from '@upstash/redis'
import { NextResponse } from 'next/server'

/**
 * Fixed-window rate limiter with atomic Redis execution and hardened memory fallback.
 *
 * Production uses Upstash Redis (`UPSTASH_REDIS_REST_URL` and
 * `UPSTASH_REDIS_REST_TOKEN`) with a single atomic Lua script so no counter can
 * ever be created without a TTL. When `REQUIRE_REDIS_RATE_LIMIT=true` is set,
 * missing Redis credentials fail closed instead of falling back to memory.
 */

export interface LimitPolicy {
   /** How many hits are allowed inside one window. */
   limit: number
   /** Window length in milliseconds. */
   windowMs: number
}

export interface LimitVerdict {
   allowed: boolean
   remaining: number
   retryAfterSeconds: number
}

export interface LimitStore {
   /** Counts one hit and reports the hit count and milliseconds left in the window. */
   hit(key: string, windowMs: number): Promise<{ count: number; ttlMs: number }>
   clear(key: string): Promise<void>
}

export const AUTH_SEND_POLICY: LimitPolicy = { limit: 6, windowMs: 10 * 60_000 }
export const AUTH_IP_POLICY: LimitPolicy = { limit: 20, windowMs: 10 * 60_000 }
export const AUTH_TARGET_DAILY_POLICY: LimitPolicy = {
   limit: 15,
   windowMs: 24 * 60 * 60_000,
}
export const SMS_GLOBAL_HOURLY_POLICY: LimitPolicy = {
   limit: 200,
   windowMs: 60 * 60_000,
}
export const AUTH_VERIFY_POLICY: LimitPolicy = {
   limit: 5,
   windowMs: 10 * 60_000,
}
export const AUTH_VERIFY_IP_POLICY: LimitPolicy = {
   limit: 20,
   windowMs: 10 * 60_000,
}
export const CHECKOUT_POLICY: LimitPolicy = { limit: 10, windowMs: 60_000 }
export const ADMIN_WRITE_POLICY: LimitPolicy = { limit: 60, windowMs: 60_000 }
export const USER_WRITE_POLICY: LimitPolicy = { limit: 40, windowMs: 60_000 }
export const HEALTH_POLICY: LimitPolicy = { limit: 60, windowMs: 60_000 }

const MAX_TRACKED_KEYS = 5000

const ATOMIC_WINDOW_LUA = [
   'local count = redis.call("INCR", KEYS[1])',
   'local ttl = redis.call("PTTL", KEYS[1])',
   'if count == 1 or ttl < 0 then',
   '  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[1]))',
   '  ttl = tonumber(ARGV[1])',
   'end',
   'return { count, ttl }',
].join('\n')

export function createMemoryStore(now: () => number = Date.now): LimitStore {
   const windows = new Map<string, { count: number; resetAt: number }>()

   function purgeExpired(current: number) {
      for (const [entryKey, entry] of windows) {
         if (entry.resetAt <= current) windows.delete(entryKey)
      }
   }

   return {
      hit(key, windowMs) {
         const current = now()
         const existing = windows.get(key)

         if (!existing || existing.resetAt <= current) {
            windows.delete(key)
            windows.set(key, { count: 1, resetAt: current + windowMs })

            if (windows.size > MAX_TRACKED_KEYS) {
               purgeExpired(current)
            }
            if (windows.size > MAX_TRACKED_KEYS) {
               const oldest = windows.keys().next()
               /* v8 ignore next */
               if (!oldest.done) windows.delete(oldest.value)
            }

            return Promise.resolve({ count: 1, ttlMs: windowMs })
         }

         existing.count += 1

         return Promise.resolve({
            count: existing.count,
            ttlMs: existing.resetAt - current,
         })
      },
      clear(key) {
         windows.delete(key)

         return Promise.resolve()
      },
   }
}

export type RedisLike = Pick<Redis, 'eval' | 'del'>

export function createRedisStore(redis: RedisLike): LimitStore {
   return {
      async hit(key, windowMs) {
         const [count, ttl] = await redis.eval<string[], [number, number]>(
            ATOMIC_WINDOW_LUA,
            [key],
            [String(windowMs)]
         )

         return { count, ttlMs: ttl > 0 ? ttl : windowMs }
      },
      async clear(key) {
         await redis.del(key)
      },
   }
}

let activeStore: LimitStore | undefined

export function assertRateLimitConfiguration(): void {
   if (
      process.env.REQUIRE_REDIS_RATE_LIMIT === 'true' &&
      (!process.env.UPSTASH_REDIS_REST_URL ||
         !process.env.UPSTASH_REDIS_REST_TOKEN)
   ) {
      throw new Error(
         'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required when REQUIRE_REDIS_RATE_LIMIT=true'
      )
   }
}

function store(): LimitStore {
   if (activeStore) return activeStore

   assertRateLimitConfiguration()

   const url = process.env.UPSTASH_REDIS_REST_URL
   const token = process.env.UPSTASH_REDIS_REST_TOKEN

   if (url && token) {
      activeStore = createRedisStore(new Redis({ url, token }))
   } else {
      console.warn(
         '[RATE_LIMIT] UPSTASH_REDIS_REST_URL/TOKEN not set; using per-instance memory'
      )
      activeStore = createMemoryStore()
   }

   return activeStore
}

/** Records one attempt against `key` and reports whether it may proceed. */
export async function consume(
   key: string,
   policy: LimitPolicy
): Promise<LimitVerdict> {
   const { count, ttlMs } = await store().hit(key, policy.windowMs)

   if (count > policy.limit) {
      return {
         allowed: false,
         remaining: 0,
         retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
      }
   }

   return {
      allowed: true,
      remaining: policy.limit - count,
      retryAfterSeconds: 0,
   }
}

/** Evaluates ordered rate-limit checks and stops on the first rejection. */
export async function consumeAll(
   checks: readonly { key: string; policy: LimitPolicy }[]
): Promise<LimitVerdict> {
   let minRemaining = Number.POSITIVE_INFINITY

   for (const check of checks) {
      const verdict = await consume(check.key, check.policy)
      if (!verdict.allowed) return verdict
      minRemaining = Math.min(minRemaining, verdict.remaining)
   }

   return {
      allowed: true,
      remaining: Number.isFinite(minRemaining) ? minRemaining : 0,
      retryAfterSeconds: 0,
   }
}

/** Clears a bucket after the protected action succeeded. */
export async function forget(key: string): Promise<void> {
   await store().clear(key)
}

/**
 * Resolves the client IP safely across reverse-proxy topologies:
 * 1. Platform-verified headers (`x-vercel-forwarded-for`, `cf-connecting-ip`).
 * 2. If `TRUST_PROXY=false`, ignores untrusted `x-forwarded-for`/`x-real-ip`.
 * 3. When `TRUSTED_PROXY_HOPS` is set (>=1), selects the Nth hop from the right
 *    of `x-forwarded-for` so client-prepended spoofed IPs are ignored.
 * 4. Otherwise reads the leftmost `x-forwarded-for` entry (overwriting proxies
 *    like Vercel) or `x-real-ip`.
 */
export function clientIp(req: Request): string {
   const vercelIp = req.headers.get('x-vercel-forwarded-for')
   if (vercelIp) {
      /* v8 ignore next */
      return (vercelIp.split(',', 1)[0] ?? '').trim()
   }

   const cfIp = req.headers.get('cf-connecting-ip')?.trim()
   if (cfIp) return cfIp

   if (process.env.TRUST_PROXY === 'false') return 'unknown'

   const forwardedFor = req.headers.get('x-forwarded-for')
   if (forwardedFor) {
      const hops = forwardedFor
         .split(',')
         .map((part) => part.trim())
         .filter(Boolean)
      const configuredHops = Number.parseInt(
         process.env.TRUSTED_PROXY_HOPS ?? '',
         10
      )

      if (Number.isInteger(configuredHops) && configuredHops >= 1) {
         const index = Math.max(0, hops.length - configuredHops)
         /* v8 ignore next */
         return hops[index] ?? 'unknown'
      }

      return hops[0] ?? 'unknown'
   }

   return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

export function limitKey(
   scope: string,
   ip: string,
   identifier: string
): string {
   return `rl:${scope}:${ip}:${identifier.slice(0, 200).toLowerCase()}`
}

/** Resets cached store state between isolated unit tests. */
export function resetRateLimitForTests(): void {
   activeStore = undefined
}

/** 429 with the standard retry hint, and never cached. */
export function tooManyRequests(retryAfterSeconds: number): NextResponse {
   return NextResponse.json(
      { status: 'fail', message: 'TOO MANY REQUESTS' },
      {
         status: 429,
         headers: {
            'Retry-After': String(retryAfterSeconds),
            'Cache-Control': 'no-store',
         },
      }
   )
}
