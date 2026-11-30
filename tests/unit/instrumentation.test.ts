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

   it('warns, but keeps booting, in production without a shared session store', async () => {
      vi.stubEnv('NEXT_RUNTIME', 'nodejs')
      vi.stubEnv('NODE_ENV', 'production')
      delete process.env.UPSTASH_REDIS_REST_URL
      delete process.env.UPSTASH_REDIS_REST_TOKEN
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
         /* captured by the spy */
      })

      /* Without Redis a refresh token issued by one instance is unknown to the
         next, so the boot says so; it does not take the shop down over it. */
      await expect(register()).resolves.toBeUndefined()
      expect(
         warn.mock.calls.some((call) =>
            String(call[0]).includes('session_store_not_shared')
         )
      ).toBe(true)

      /* An operator who wants the hard contract gets it. */
      vi.stubEnv('REQUIRE_REDIS_SESSION_STORE', 'true')
      await expect(register()).rejects.toThrow(/UPSTASH_REDIS_REST_URL/)

      warn.mockRestore()
   })

   it('boots in development without Redis', async () => {
      vi.stubEnv('NEXT_RUNTIME', 'nodejs')
      vi.stubEnv('NODE_ENV', 'development')
      delete process.env.UPSTASH_REDIS_REST_URL
      delete process.env.UPSTASH_REDIS_REST_TOKEN

      await expect(register()).resolves.toBeUndefined()
   })
})
