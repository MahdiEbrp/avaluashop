/**
 * One structured line per server error, in the same shape as
 * `notification_failed` and `reconcile_completed`.
 *
 * Before this module a failure had two possible fates, and neither was useful:
 *
 *  - A route with a `try/catch` wrote `console.error('[ORDERS_POST]', error)` —
 *    a tag and a stack, with no route, method, status, request id or duration.
 *    Once the log holds more than a handful of lines, two such records cannot be
 *    told apart, and nothing can be grouped or alerted on.
 *  - A route *without* one (and every server render) wrote whatever Next decided
 *    to write. Nothing of ours ran at all, so the page that showed a customer a
 *    digest left no record anywhere that could be joined to it.
 *
 * The invariant this module exists to keep: **every 5xx the app produces is one
 * JSON line, and the digest on the customer's screen appears in it.** A digest
 * is the only thing a customer can quote to support; a log that cannot be
 * searched by it makes that quote useless.
 *
 * What is deliberately *not* logged: headers. `onRequestError` hands over the
 * raw request headers, which carry the session cookie and the bearer token. A
 * log drain is a much larger audience than the request was.
 */

export type ErrorKind = 'route' | 'render' | 'action' | 'proxy'

/** The subset of Next's `RequestErrorContext` this module reads. */
export interface RequestErrorContext {
   routerKind?: 'Pages Router' | 'App Router'
   routePath?: string
   routeType?: ErrorKind
   renderSource?: string
   revalidateReason?: string
}

export interface ErrorEvent {
   event: 'request_error'
   severity: 'error'
   kind: ErrorKind | 'unknown'
   /** The route template, e.g. `/api/admin/products/[productId]`. */
   routePath: string
   routerKind: string
   method: string
   /** The path with query string stripped: query strings carry tokens. */
   path: string
   /** Next's hash of the error; the same value the customer sees. */
   digest: string | null
   errorName: string
   errorCode: string
   /** Already assumed to be a server-side 5xx. */
   status: 500
   at: string
}

/** Anything that must not reach a log. */
const REDACTED = '[redacted]'

/**
 * Strip the query string and anything that looks like a token or credential
 * from a request path.
 *
 * The callback route receives the gateway token as `?token=…`; the login page
 * takes `?next=…`; password resets carry a code. A path is the part of the
 * request that is safe to keep, but only once the query string is gone.
 */
export function safePath(rawPath: string): string {
   if (typeof rawPath !== 'string' || rawPath === '') return '/'

   /* `split(x, 1)` stops after the first separator: the tail (the query, the
      fragment, the token) is never materialized. `''` only arises for a path
      that began with the separator, which is not a path. */
   const withoutQuery = rawPath.split('?', 1)[0].split('#', 1)[0] || '/'
   const capped =
      withoutQuery.length > 300
         ? `${withoutQuery.slice(0, 300)}…`
         : withoutQuery

   /* A path segment that looks like a secret is replaced rather than truncated:
      knowing it was there is enough, and its prefix may still be sensitive. */
   return capped
      .split('/')
      .map((segment) =>
         /^(?:[A-Za-z0-9_-]{40,}|[A-Fa-f0-9]{32,})$/.test(segment)
            ? REDACTED
            : segment
      )
      .join('/')
}

export function errorCodeOf(error: unknown): string {
   if (error && typeof error === 'object') {
      const code = (error as { code?: unknown }).code
      if (typeof code === 'string' && code !== '') return code
      if (typeof code === 'number') return String(code)
   }

   if (error instanceof Error && error.message) {
      /* Prisma guard errors are thrown as messages (`PAYMENT_STATE_CONFLICT`),
         so the message is the only code there is. It is capped because a raw
         message may contain a query fragment. */
      return error.message.slice(0, 120)
   }

   if (typeof error === 'string' && error !== '') return error.slice(0, 120)

   return 'UNKNOWN_ERROR'
}

function digestOf(error: unknown): string | null {
   if (!error || typeof error !== 'object') return null

   const digest = (error as { digest?: unknown }).digest

   return typeof digest === 'string' && digest !== '' ? digest : null
}

function kindOf(context: RequestErrorContext): ErrorKind | 'unknown' {
   const type = context.routeType

   const known: readonly string[] = ['route', 'render', 'action', 'proxy']

   return typeof type === 'string' && known.includes(type) ? type : 'unknown'
}

export interface ErrorContext {
   path?: string
   method?: string
   routePath?: string
   routeType?: string
   routerKind?: string
}

/**
 * Build the entry without writing it, so a test can assert on the fields
 * instead of parsing stdout.
 */
export function buildErrorEvent(
   error: unknown,
   request: ErrorContext = {},
   context: RequestErrorContext = {},
   now: Date = new Date()
): ErrorEvent {
   return {
      event: 'request_error',
      severity: 'error',
      kind: kindOf(context),
      routePath: context.routePath ?? 'unknown',
      routerKind: context.routerKind ?? 'unknown',
      method: (request.method ?? 'GET').toUpperCase().slice(0, 10),
      path: safePath(request.path ?? context.routePath ?? '/'),
      digest: digestOf(error),
      errorName: error instanceof Error ? error.name : typeof error,
      errorCode: errorCodeOf(error),
      status: 500,
      at: now.toISOString(),
   }
}

/**
 * Write one line. Never throws: an observability hook that can fail the request
 * it is observing turns a handled error into a crashed render.
 */
export function reportRequestError(
   error: unknown,
   request: ErrorContext = {},
   context: RequestErrorContext = {},
   sink: (line: string) => void = (line) => {
      console.error(line)
   }
): ErrorEvent {
   const event = buildErrorEvent(error, request, context)

   try {
      sink(JSON.stringify(event))
   } catch {
      /* A sink that cannot write (a full stdout pipe, a closed logger) must not
         become the error being reported. The original failure still reaches the
         client through Next's own path. */
   }

   return event
}

/**
 * Whether an error was the database refusing a request rather than the app
 * failing.
 *
 * The distinction matters for the status code, not for the log: an expired
 * session token or a self-inflicted constraint violation is a `4xx` the caller
 * can act on, while anything else that reaches an uncaught handler is a `5xx`
 * we should be woken for.
 *
 * Prisma's own code is the reliable signal. The message is not: it is rendered
 * text and changes between versions.
 */
const CLIENT_ERROR_PRISMA_CODES = new Set([
   'P2000', // value too long for the column
   'P2002', // unique constraint
   'P2003', // foreign key constraint
   'P2025', // record required but not found
])

/** Errors the app throws as messages, which the routes already map to a status. */
const CLIENT_ERROR_MESSAGES = new Set([
   'INVALID_ID',
   'METHOD_NOT_ALLOWED',
   'NOT_FOUND',
])

export function isClientError(error: unknown): boolean {
   if (!error || typeof error !== 'object') return false

   const code = (error as { code?: unknown }).code
   if (typeof code === 'string' && CLIENT_ERROR_PRISMA_CODES.has(code)) {
      return true
   }

   const name = (error as { name?: unknown }).name
   if (name === 'ZodError') return true

   return error instanceof Error && CLIENT_ERROR_MESSAGES.has(error.message)
}

/**
 * Run a route handler so that an error it does not handle itself is still
 * logged before Next turns it into a response.
 *
 * Only three routes have no `try/catch` of their own (the two logouts and the
 * install status probe). `onRequestError` should see their failures, but
 * "should" is doing a lot of work in that sentence: whether Next calls the hook
 * for an uncaught *route* error is a detail of its internals, and a guarantee
 * that silently stops holding is exactly the class of bug this phase exists to
 * remove. Wrapping them costs three lines and removes the doubt.
 *
 * A `4xx` is re-thrown untouched — the route's own answer is not made worse by
 * being observed, and a request that is merely unauthorised is not an
 * observability event.
 */
export async function observeRouteHandler<T>(
   handler: () => Promise<T>
): Promise<T> {
   try {
      return await handler()
   } catch (error) {
      if (!isClientError(error)) {
         reportRequestError(error, {}, { routeType: 'route' })
      }

      throw error
   }
}
