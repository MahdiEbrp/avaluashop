import {
   AUTH_SEND_POLICY,
   type LimitPolicy,
   type RedisLike,
   assertRateLimitConfiguration,
   clientIp,
   consume,
   consumeAll,
   createMemoryStore,
   createRedisStore,
   forget,
   limitKey,
   tooManyRequests,
} from '@/lib/rate-limit'

import { ipv4 } from '../support/ip'

const redisState = vi.hoisted(() => ({
   instance: {},
   configs: [] as { url: string; token: string }[],
}))

vi.mock('@upstash/redis', () => ({
   Redis: function RedisMock(config: { url: string; token: string }) {
      redisState.configs.push(config)
      return redisState.instance
   },
}))

/** An in-memory stand-in implementing atomic `eval` and `del`. */
function fakeRedis() {
   const values = new Map<string, { value: number; expiresAt: number }>()

   return {
      eval: vi.fn(
         (
            _script: string,
            keys: string[],
            args: (string | number)[]
         ): Promise<[number, number]> => {
            const key = keys[0]
            const windowMs = Number(args[0])
            const live = values.get(key)
            if (!live || live.expiresAt <= Date.now()) {
               values.set(key, {
                  value: 1,
                  expiresAt: Date.now() + windowMs,
               })
               return Promise.resolve([1, windowMs])
            }
            live.value += 1
            return Promise.resolve([live.value, live.expiresAt - Date.now()])
         }
      ),
      del: vi.fn((key: string) => {
         values.delete(key)
         return Promise.resolve(1)
      }),
   }
}

const policy: LimitPolicy = { limit: 2, windowMs: 60_000 }

beforeEach(() => {
   vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
   })
})

afterEach(() => {
   vi.unstubAllEnvs()
   vi.restoreAllMocks()
   vi.resetModules()
   redisState.configs.length = 0
})

describe('memory store', () => {
   it('counts hits and reports the time left in the window', async () => {
      let now = 1000
      const store = createMemoryStore(() => now)

      await expect(store.hit('a', 10_000)).resolves.toEqual({
         count: 1,
         ttlMs: 10_000,
      })
      now += 4000
      await expect(store.hit('a', 10_000)).resolves.toEqual({
         count: 2,
         ttlMs: 6000,
      })
   })

   it('starts a fresh window once the old one has expired', async () => {
      let now = 0
      const store = createMemoryStore(() => now)

      await store.hit('a', 1000)
      now = 1000
      await expect(store.hit('a', 1000)).resolves.toEqual({
         count: 1,
         ttlMs: 1000,
      })
   })

   it('clears a key on request', async () => {
      const store = createMemoryStore()

      await store.hit('a', 60_000)
      await store.clear('a')
      await expect(store.hit('a', 60_000)).resolves.toMatchObject({ count: 1 })
   })

   it('sweeps expired keys before evicting live entries at capacity', async () => {
      let now = 1000
      const store = createMemoryStore(() => now)

      await store.hit('expired-entry', 500)
      for (let index = 0; index < 4999; index += 1) {
         await store.hit(`live-${index}`, 60_000)
      }

      /* Advance past `expired-entry` so the sweep frees space without evicting `live-0`. */
      now = 2000
      await store.hit('brand-new', 60_000)
      await expect(store.hit('live-0', 60_000)).resolves.toMatchObject({
         count: 2,
      })
   })

   it('evicts the oldest key once the map is over its cap and nothing is expired', async () => {
      const store = createMemoryStore()

      await store.hit('first', 60_000)
      await store.hit('first', 60_000)
      for (let index = 0; index < 5000; index += 1) {
         await store.hit(`filler-${index}`, 60_000)
      }

      await expect(store.hit('first', 60_000)).resolves.toMatchObject({
         count: 1,
      })
   })
})

describe('redis store', () => {
   it('executes an atomic Lua increment + TTL script via eval', async () => {
      const redis = fakeRedis()
      const store = createRedisStore(redis as unknown as RedisLike)

      const first = await store.hit('k', 60_000)
      const second = await store.hit('k', 60_000)

      expect(redis.eval).toHaveBeenCalledTimes(2)
      expect(first.count).toBe(1)
      expect(second.count).toBe(2)
      expect(second.ttlMs).toBeGreaterThan(0)
   })

   it('falls back to the full window when the returned TTL is not positive', async () => {
      const redis = fakeRedis()
      redis.eval.mockResolvedValueOnce([3, -1])
      const store = createRedisStore(redis as unknown as RedisLike)

      await expect(store.hit('k', 5000)).resolves.toEqual({
         count: 3,
         ttlMs: 5000,
      })
   })

   it('deletes the key on clear', async () => {
      const redis = fakeRedis()
      const store = createRedisStore(redis as unknown as RedisLike)

      await store.clear('k')
      expect(redis.del).toHaveBeenCalledWith('k')
   })
})

describe('consume, forget, and production Redis policy', () => {
   it('allows up to the limit and then reports the wait', async () => {
      vi.stubEnv('UPSTASH_REDIS_REST_URL', '')
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
      const limiter = await import('@/lib/rate-limit')

      const one = await limiter.consume('c1', policy)
      const two = await limiter.consume('c1', policy)
      const three = await limiter.consume('c1', policy)

      expect(one).toEqual({
         allowed: true,
         remaining: 1,
         retryAfterSeconds: 0,
      })
      expect(two).toEqual({
         allowed: true,
         remaining: 0,
         retryAfterSeconds: 0,
      })
      expect(three.allowed).toBe(false)
      expect(three.retryAfterSeconds).toBeGreaterThanOrEqual(1)
   })

   it('lets a cleared key start over', async () => {
      vi.stubEnv('UPSTASH_REDIS_REST_URL', '')
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
      const limiter = await import('@/lib/rate-limit')

      await limiter.consume('c2', policy)
      await limiter.consume('c2', policy)
      await limiter.forget('c2')

      await expect(limiter.consume('c2', policy)).resolves.toMatchObject({
         allowed: true,
      })
   })

   it('warns once and uses memory when Upstash is not configured', async () => {
      vi.stubEnv('UPSTASH_REDIS_REST_URL', '')
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
      const limiter = await import('@/lib/rate-limit')

      await limiter.consume('c3', AUTH_SEND_POLICY)
      await limiter.consume('c3', AUTH_SEND_POLICY)

      expect(console.warn).toHaveBeenCalledTimes(1)
      expect(console.warn).toHaveBeenCalledWith(
         expect.stringContaining('[RATE_LIMIT]')
      )
   })

   it('fails closed when REQUIRE_REDIS_RATE_LIMIT=true and Upstash is missing', async () => {
      vi.stubEnv('UPSTASH_REDIS_REST_URL', '')
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
      vi.stubEnv('REQUIRE_REDIS_RATE_LIMIT', 'true')
      const limiter = await import('@/lib/rate-limit')

      expect(() => {
         limiter.assertRateLimitConfiguration()
      }).toThrow(/REQUIRE_REDIS_RATE_LIMIT/)
      await expect(limiter.consume('c-strict', policy)).rejects.toThrow(
         /REQUIRE_REDIS_RATE_LIMIT/
      )
   })

   it('passes assertRateLimitConfiguration when Upstash is configured or not required', () => {
      vi.stubEnv('REQUIRE_REDIS_RATE_LIMIT', 'false')
      expect(() => {
         assertRateLimitConfiguration()
      }).not.toThrow()

      vi.stubEnv('REQUIRE_REDIS_RATE_LIMIT', 'true')
      vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://example.upstash.io')
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'tok')
      expect(() => {
         assertRateLimitConfiguration()
      }).not.toThrow()
   })

   it('shares the budget through Redis when Upstash is configured', async () => {
      vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://example.upstash.io')
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'token-value')
      redisState.instance = fakeRedis()
      const limiter = await import('@/lib/rate-limit')

      await limiter.consume('c4', policy)
      await limiter.consume('c4', policy)
      const blocked = await limiter.consume('c4', policy)
      await limiter.forget('c4')

      expect(redisState.configs).toEqual([
         { url: 'https://example.upstash.io', token: 'token-value' },
      ])
      expect(blocked.allowed).toBe(false)
      expect(console.warn).not.toHaveBeenCalled()
      expect(
         (redisState.instance as ReturnType<typeof fakeRedis>).del
      ).toHaveBeenCalledWith('c4')
   })

   it('exposes the module-level helpers', async () => {
      await expect(consume('module-level', policy)).resolves.toMatchObject({
         allowed: true,
      })
      await expect(
         consumeAll([
            { key: 'ca-1', policy },
            { key: 'ca-2', policy },
         ])
      ).resolves.toMatchObject({ allowed: true, remaining: 1 })
      await consume('ca-2', policy)
      await expect(
         consumeAll([
            { key: 'ca-1', policy },
            { key: 'ca-2', policy },
         ])
      ).resolves.toMatchObject({ allowed: false, remaining: 0 })
      await expect(consumeAll([])).resolves.toEqual({
         allowed: true,
         remaining: 0,
         retryAfterSeconds: 0,
      })
      await expect(forget('module-level')).resolves.toBeUndefined()
   })
})

describe('client identity and keys', () => {
   it('prefers x-vercel-forwarded-for, cf-connecting-ip, and TRUSTED_PROXY_HOPS', () => {
      const spoofed = ipv4(192, 0, 2, 4)
      const proxyAdded = ipv4(203, 0, 113, 9)
      const vercelEdge = ipv4(198, 51, 100, 77)
      const cfEdge = ipv4(198, 51, 100, 88)

      const vercelReq = new Request('http://localhost', {
         headers: {
            'x-vercel-forwarded-for': `${vercelEdge}, ${ipv4(10, 0, 0, 1)}`,
            'x-forwarded-for': `${spoofed}, ${proxyAdded}`,
         },
      })
      expect(clientIp(vercelReq)).toBe(vercelEdge)

      const cfReq = new Request('http://localhost', {
         headers: {
            'cf-connecting-ip': cfEdge,
            'x-forwarded-for': spoofed,
         },
      })
      expect(clientIp(cfReq)).toBe(cfEdge)

      const xffReq = new Request('http://localhost', {
         headers: { 'x-forwarded-for': `${spoofed}, ${proxyAdded}` },
      })
      /* Default: the rightmost entry — what the nearest trusted proxy appended,
         not what the client wrote. */
      expect(clientIp(xffReq)).toBe(proxyAdded)

      vi.stubEnv('TRUSTED_PROXY_HOPS', '1')
      expect(clientIp(xffReq)).toBe(proxyAdded)

      vi.stubEnv('TRUSTED_PROXY_HOPS', '2')
      expect(clientIp(xffReq)).toBe(spoofed)

      vi.stubEnv('TRUSTED_PROXY_HOPS', 'not-a-number')
      expect(clientIp(xffReq)).toBe(proxyAdded)

      vi.stubEnv('TRUSTED_PROXY_HOPS', '9')
      expect(clientIp(xffReq)).toBe(spoofed)
   })

   it('cannot be fooled by a client-chosen X-Forwarded-For behind a plain proxy', () => {
      /* An attacker rotates the header per request; the value their own proxy
         appends is what the limiter must key on. */
      const seen = new Set(
         [1, 2, 3].map((n) => {
            const forged = `10.0.0.${n}`
            const real = ipv4(198, 51, 100, 9)

            return clientIp(
               new Request('http://localhost', {
                  headers: { 'x-forwarded-for': `${forged}, ${real}` },
               })
            )
         })
      )

      expect([...seen]).toEqual([ipv4(198, 51, 100, 9)])
   })

   it('ignores proxy headers when TRUST_PROXY=false and falls back to x-real-ip / unknown', () => {
      const realIp = ipv4(198, 51, 100, 2)
      const real = new Request('http://localhost', {
         headers: { 'x-real-ip': realIp },
      })
      const blankXff = new Request('http://localhost', {
         headers: { 'x-forwarded-for': ' , ' },
      })
      const none = new Request('http://localhost')

      expect(clientIp(real)).toBe(realIp)
      expect(clientIp(blankXff)).toBe('unknown')
      expect(clientIp(none)).toBe('unknown')

      vi.stubEnv('TRUST_PROXY', 'false')
      expect(clientIp(real)).toBe('unknown')
   })

   it('builds keys from scope, address and a case-folded identifier', () => {
      expect(limitKey('otp-send', ipv4(1, 2, 3, 4), 'Buyer@Example.com')).toBe(
         'rl:otp-send:1.2.3.4:buyer@example.com'
      )
   })

   it('answers 429 with Retry-After and never caches', async () => {
      const response = tooManyRequests(42)

      expect(response.status).toBe(429)
      expect(response.headers.get('Retry-After')).toBe('42')
      expect(response.headers.get('Cache-Control')).toBe('no-store')
      await expect(response.json()).resolves.toEqual({
         status: 'fail',
         message: 'TOO MANY REQUESTS',
      })
   })
})
