/**
 * Retry policy for `scripts/apply-sql.mjs`.
 *
 * The 2026-12-05 production deploy died six migrations in with
 * `Error: Connection terminated unexpectedly`, followed by `Unhandled 'error'
 * event` and a stack trace from inside `pg`. Two things went wrong there, and
 * only one of them is about retries:
 *
 * 1. `client.on('error')` had no listener. `pg`'s Client is an EventEmitter, and
 *    an `'error'` event with no listener is thrown — so a dropped socket became
 *    an uncaught exception, which took the build down *without* naming the
 *    migration that was in flight.
 * 2. Nothing reconnected. A pooler that drops an idle connection is normal
 *    behaviour on Neon, not a bug; a migration runner that treats every drop as
 *    fatal cannot survive a multi-file run.
 *
 * The decision of *which* errors are worth retrying lives here, separated from
 * the socket handling, because it is the part with a wrong answer that would be
 * expensive: retrying a syntax error three times turns one clear failure into
 * three slow ones. `tests/unit/scripts/sql-retry.test.ts` pins it.
 */

/** Exponential backoff base, in milliseconds. */
export const RETRY_DELAY_MS = 1000

/** How many times one statement is attempted before giving up. */
export const MAX_ATTEMPTS = 3

/**
 * Errors that mean "the socket went away", as opposed to "the SQL is wrong".
 *
 * Matched on the message because `pg` surfaces a dropped pooler connection as a
 * plain `Error` with no `code` — there is no `err.code === 'ECONNRESET'` to
 * switch on for the common case. The Node-level codes are included for the
 * cases where they *are* set.
 *
 * @param {unknown} error
 * @returns {boolean}
 */
export function isRecoverable(error) {
   const message =
      error && typeof error === 'object' && 'message' in error
         ? String(/** @type {{ message?: unknown }} */ (error).message ?? '')
         : String(error ?? '')
   const code =
      error && typeof error === 'object' && 'code' in error
         ? String(/** @type {{ code?: unknown }} */ (error).code ?? '')
         : ''
   /* `terminated` covers "Connection terminated unexpectedly" and
      "Connection terminated due to connection timeout". The rest are the
      socket-level errors that surface before pg gets a chance to reword them. */
   return /terminated|ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND/i.test(
      `${message} ${code}`
   )
}

/**
 * Delay before attempt `attempt` (1-based: the delay that follows attempt 1 is
 * `delayFor(1)`).
 *
 * Linear, not exponential: the run applies at most a dozen files and the
 * window a pooler needs to come back is small. An exponential curve here would
 * only make a doomed build slower.
 *
 * @param {number} attempt
 * @param {number} [base]
 * @returns {number}
 */
export function delayFor(attempt, base = RETRY_DELAY_MS) {
   return base * Math.max(1, attempt)
}

/**
 * Run `operation`, retrying recoverable failures.
 *
 * `onRetry` is called with the error and the attempt number that just failed,
 * so the caller can log and rebuild its connection. A non-recoverable error
 * throws on the first attempt: a SQL mistake must not be retried.
 *
 * @template T
 * @param {() => Promise<T>} operation
 * @param {{ attempts?: number, baseDelay?: number, onRetry?: (error: unknown, attempt: number) => Promise<void> | void, sleep?: (ms: number) => Promise<void> }} [options]
 * @returns {Promise<T>}
 */
export async function withRetry(operation, options = {}) {
   const attempts = options.attempts ?? MAX_ATTEMPTS
   const baseDelay = options.baseDelay ?? RETRY_DELAY_MS
   const sleep =
      options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))

   for (let attempt = 1; ; attempt += 1) {
      try {
         return await operation()
      } catch (error) {
         if (!isRecoverable(error) || attempt >= attempts) throw error
         await options.onRetry?.(error, attempt)
         await sleep(delayFor(attempt, baseDelay))
      }
   }
}
