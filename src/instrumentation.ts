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

/**
 * Every server error that Next catches — a thrown route handler, a failed
 * render, a server action — passes through here before the response is decided.
 *
 * Without it the only record of a failed render was whatever Next printed, and
 * the digest shown on the error page appeared nowhere in it. A support ticket
 * quoting `digest 3f2a…` could not be joined to a log line, because no log line
 * contained the digest.
 *
 * `headers` is deliberately dropped: it holds the session cookie and the bearer
 * token, and a log drain is read by more people than the request was.
 */
export async function onRequestError(
   error: unknown,
   request: Readonly<{ path: string; method: string; headers: unknown }>,
   context: Readonly<{
      routerKind: 'Pages Router' | 'App Router'
      routePath: string
      routeType: 'render' | 'route' | 'action' | 'proxy'
      renderSource?: string
      revalidateReason?: string
   }>
) {
   if (process.env.NEXT_RUNTIME !== 'nodejs') return

   /* Imported lazily: the instrumentation module is loaded for every runtime
      (including edge), and this module pulls in a Node-only code path. */
   const { reportRequestError } = await import('@/lib/observability/errors')

   reportRequestError(error, request, context)
}
