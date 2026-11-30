import { register } from '@/instrumentation'

afterEach(() => {
   vi.unstubAllEnvs()
})

describe('register', () => {
   it('does nothing outside the Node.js runtime', async () => {
      vi.stubEnv('NEXT_RUNTIME', 'edge')
      vi.stubEnv('JWT_SECRET_KEY', '')

      await expect(register()).resolves.toBeUndefined()
   })

   it('passes when the JWT secret is valid', async () => {
      vi.stubEnv('NEXT_RUNTIME', 'nodejs')

      await expect(register()).resolves.toBeUndefined()
   })

   it('fails the boot when the JWT secret is missing', async () => {
      vi.stubEnv('NEXT_RUNTIME', 'nodejs')
      vi.stubEnv('JWT_SECRET_KEY', '')

      await expect(register()).rejects.toThrow(/JWT_SECRET_KEY/)
   })

   it('fails the boot in production without a shared session store', async () => {
      vi.stubEnv('NEXT_RUNTIME', 'nodejs')
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.UPSTASH_REDIS_REST_URL
      delete process.env.UPSTASH_REDIS_REST_TOKEN

      /* Without Redis, a refresh token issued by one instance is unknown to the
         next: every customer is logged out after an hour. That is a deploy
         error, not something to discover from a support ticket. */
      await expect(register()).rejects.toThrow(/UPSTASH_REDIS_REST_URL/)

      vi.stubEnv('REQUIRE_REDIS_SESSION_STORE', 'false')
      await expect(register()).resolves.toBeUndefined()
   })

   it('boots in development without Redis', async () => {
      vi.stubEnv('NEXT_RUNTIME', 'nodejs')
      vi.stubEnv('NODE_ENV', 'development')
      delete process.env.UPSTASH_REDIS_REST_URL
      delete process.env.UPSTASH_REDIS_REST_TOKEN

      await expect(register()).resolves.toBeUndefined()
   })
})
