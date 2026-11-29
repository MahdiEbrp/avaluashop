/**
 * Runs once when the Node.js server starts. Missing or invalid cryptographic
 * or rate-limit configuration fails the boot instead of failing at runtime.
 */
export async function register() {
   if (process.env.NEXT_RUNTIME !== 'nodejs') return

   const [{ jwtVerificationSecrets }, { assertRateLimitConfiguration }] =
      await Promise.all([import('@/lib/jwt'), import('@/lib/rate-limit')])

   jwtVerificationSecrets()
   assertRateLimitConfiguration()
}
