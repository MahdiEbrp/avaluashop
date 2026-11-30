/**
 * Runs once when the Node.js server starts. Missing or invalid cryptographic,
 * rate-limit or session-store configuration fails the boot instead of failing
 * at runtime.
 *
 * The session store check matters most: without a shared Redis, a refresh token
 * issued by one serverless instance is unknown to the next, so every customer is
 * silently logged out after an hour. Failing the boot makes that a deploy-time
 * error instead of a support ticket.
 */
export async function register() {
   if (process.env.NEXT_RUNTIME !== 'nodejs') return

   const [
      { jwtVerificationSecrets },
      { assertRateLimitConfiguration },
      { assertSessionStoreConfiguration },
   ] = await Promise.all([
      import('@/lib/jwt'),
      import('@/lib/rate-limit'),
      import('@/lib/session-store'),
   ])

   jwtVerificationSecrets()
   assertRateLimitConfiguration()
   assertSessionStoreConfiguration()
}
