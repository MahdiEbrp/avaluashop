import {
   JWT_AUDIENCE,
   JWT_ISSUER,
   jwtSecret,
   jwtVerificationSecrets,
   signJWT,
   verifyJWT,
} from '@/lib/jwt'
import { SignJWT } from 'jose'

const encoder = () => new TextEncoder().encode(process.env.JWT_SECRET_KEY)

beforeEach(() => {
   vi.spyOn(console, 'error').mockImplementation(() => {
      /* noop */
   })
})

afterEach(() => {
   vi.unstubAllEnvs()
   vi.restoreAllMocks()
})

describe('jwt', () => {
   it('signs a token that verifies with issuer, audience, kid, jti, and HS256 pinned', async () => {
      const token = await signJWT(
         { sub: 'user-1', role: 'admin' },
         { exp: '5m' }
      )
      const payload = await verifyJWT<{
         sub: string
         role: string
         iss: string
         aud: string
         jti: string
         type: string
      }>(token)

      expect(payload.sub).toBe('user-1')
      expect(payload.role).toBe('admin')
      expect(payload.iss).toBe(JWT_ISSUER)
      expect(payload.aud).toBe(JWT_AUDIENCE)
      expect(payload.type).toBe('access')
      expect(payload.jti.length).toBeGreaterThan(0)

      const header = JSON.parse(atob(token.split('.', 1)[0]))
      expect(header.alg).toBe('HS256')
      expect(header.kid).toBe('current')
   })

   it('preserves explicit jti and refresh token type when provided', async () => {
      const token = await signJWT(
         { sub: 'user-1', role: 'user', type: 'refresh' },
         { exp: '7d', jti: 'custom-jti' }
      )
      const payload = await verifyJWT<{ jti: string; type: string }>(token)

      expect(payload.jti).toBe('custom-jti')
      expect(payload.type).toBe('refresh')
   })

   it('sets issued-at and expiry from the requested lifetime', async () => {
      const token = await signJWT(
         { sub: 'user-1', role: 'user' },
         { exp: '5m' }
      )
      const claims = await verifyJWT<{ iat: number; exp: number }>(token)

      expect(claims.exp - claims.iat).toBe(300)
   })

   it('round-trips the user role', async () => {
      const token = await signJWT(
         { sub: 'user-2', role: 'user' },
         { exp: '1h' }
      )

      await expect(verifyJWT<{ role: string }>(token)).resolves.toMatchObject({
         sub: 'user-2',
         role: 'user',
      })
   })

   it('verifies tokens signed with JWT_SECRET_KEY_PREVIOUS during key rotation', async () => {
      const oldSecret = 'previous-secret-key-that-is-at-least-32-chars!!'
      const newSecret = 'current-secret-key-that-is-at-least-32-chars!!!'

      vi.stubEnv('JWT_SECRET_KEY', oldSecret)
      const oldToken = await signJWT(
         { sub: 'rotated-user', role: 'user' },
         { exp: '5m' }
      )

      vi.stubEnv('JWT_SECRET_KEY', newSecret)
      vi.stubEnv('JWT_SECRET_KEY_PREVIOUS', oldSecret)

      expect(jwtVerificationSecrets()).toHaveLength(2)
      await expect(verifyJWT<{ sub: string }>(oldToken)).resolves.toMatchObject(
         {
            sub: 'rotated-user',
         }
      )
   })

   it('validates JWT_SECRET_KEY_PREVIOUS length when set', () => {
      const secret = 'x'.repeat(32)
      vi.stubEnv('JWT_SECRET_KEY', secret)
      vi.stubEnv('JWT_SECRET_KEY_PREVIOUS', '')
      expect(jwtVerificationSecrets()).toHaveLength(1)

      vi.stubEnv('JWT_SECRET_KEY_PREVIOUS', 'too-short')
      expect(() => jwtVerificationSecrets()).toThrow(
         /JWT_SECRET_KEY_PREVIOUS must be set to at least 32 characters/
      )
   })

   it('refuses a secret shorter than 32 characters', () => {
      vi.stubEnv('JWT_SECRET_KEY', 'too-short')

      expect(() => jwtSecret()).toThrow(/must be set to at least 32 characters/)
   })

   it('rejects a token signed with another secret without logging a server error', async () => {
      const foreign = await new SignJWT({ role: 'admin' })
         .setProtectedHeader({ alg: 'HS256' })
         .setIssuer(JWT_ISSUER)
         .setAudience(JWT_AUDIENCE)
         .setSubject('intruder')
         .sign(new TextEncoder().encode('a-completely-different-secret-key'))

      await expect(verifyJWT(foreign)).rejects.toThrow()
      /* A rejected token is a normal event (every stale cookie produces one);
         logging it per request buried the errors that matter. */
      expect(console.error).not.toHaveBeenCalled()
   })

   it('rejects an expired token', async () => {
      const expired = await new SignJWT({ role: 'user' })
         .setProtectedHeader({ alg: 'HS256' })
         .setIssuer(JWT_ISSUER)
         .setAudience(JWT_AUDIENCE)
         .setSubject('user-3')
         .setExpirationTime('-1m')
         .sign(encoder())

      await expect(verifyJWT(expired)).rejects.toThrow(/exp/i)
   })

   it('rejects another HMAC family even over the same secret', async () => {
      const hs512 = await new SignJWT({ role: 'user' })
         .setProtectedHeader({ alg: 'HS512' })
         .setIssuer(JWT_ISSUER)
         .setAudience(JWT_AUDIENCE)
         .setSubject('user-4')
         .sign(encoder())

      await expect(verifyJWT(hs512)).rejects.toMatchObject({
         code: 'ERR_JOSE_ALG_NOT_ALLOWED',
      })
   })

   it('rejects a token without the expected issuer or audience', async () => {
      const wrongIssuer = await new SignJWT({ role: 'admin' })
         .setProtectedHeader({ alg: 'HS256' })
         .setIssuer('someone-else')
         .setAudience(JWT_AUDIENCE)
         .setSubject('user-5')
         .setExpirationTime('5m')
         .sign(encoder())

      await expect(verifyJWT(wrongIssuer)).rejects.toThrow(/iss/i)

      const wrongAudience = await new SignJWT({ role: 'admin' })
         .setProtectedHeader({ alg: 'HS256' })
         .setIssuer(JWT_ISSUER)
         .setAudience('other-app')
         .setSubject('user-5')
         .setExpirationTime('5m')
         .sign(encoder())

      await expect(verifyJWT(wrongAudience)).rejects.toThrow(/aud/i)
   })

   it('refuses to sign or verify when the secret is missing', async () => {
      vi.stubEnv('JWT_SECRET_KEY', '')

      await expect(
         signJWT({ sub: 'user-6', role: 'user' }, { exp: '5m' })
      ).rejects.toThrow(/JWT_SECRET_KEY/)
      await expect(verifyJWT('a.b.c')).rejects.toThrow(/JWT_SECRET_KEY/)
   })

   it('refuses a primary secret shorter than 32 characters', () => {
      vi.stubEnv('JWT_SECRET_KEY', 'too-short')

      expect(() => jwtSecret()).toThrow(/at least 32 characters/)
   })

   it('returns the secret bytes when it is long enough', () => {
      vi.stubEnv('JWT_SECRET_KEY', 'x'.repeat(32))

      expect(jwtSecret()).toHaveLength(32)
   })
})
