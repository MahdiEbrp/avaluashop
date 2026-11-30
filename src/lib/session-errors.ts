/**
 * The difference between "this token is not valid" and "I could not check".
 *
 * `proxy.ts` used to wrap JWT verification *and* the server-side revocation
 * lookup in one `catch`, so a Redis outage answered 401 to every API call and
 * deleted every session cookie for every page — a five-second Redis blip logged
 * the whole shop out, and the customers' cookies were gone before the store came
 * back. A token that fails verification is a session problem (401, clear the
 * cookie); a backend that throws is an infrastructure problem (503, keep it).
 */
export class SessionInfrastructureError extends Error {
   constructor(
      message: string,
      readonly cause?: unknown
   ) {
      super(message)
      this.name = 'SessionInfrastructureError'
   }
}

/**
 * Runs a session-store operation and converts any thrown error into
 * `SessionInfrastructureError`. The failure is logged with its own tag so the
 * platform log can alert on it separately from a rejected token.
 */
export async function withSessionStore<T>(
   operation: string,
   run: () => Promise<T>
): Promise<T> {
   try {
      return await run()
   } catch (error) {
      console.error(
         JSON.stringify({
            event: 'session_store_unavailable',
            severity: 'error',
            operation,
            errorCode: error instanceof Error ? error.message : 'UNKNOWN_ERROR',
         })
      )

      throw new SessionInfrastructureError('SESSION_STORE_UNAVAILABLE', error)
   }
}

/** Whether an error means "the session state could not be read", not "invalid". */
export function isSessionInfrastructureError(
   error: unknown
): error is SessionInfrastructureError {
   return error instanceof SessionInfrastructureError
}
