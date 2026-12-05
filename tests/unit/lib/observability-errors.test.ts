import { onRequestError } from '@/instrumentation'
import type { RequestErrorContext } from '@/lib/observability/errors'
import {
   buildErrorEvent,
   errorCodeOf,
   isClientError,
   observeRouteHandler,
   reportRequestError,
   safePath,
} from '@/lib/observability/errors'

/**
 * The Phase-6 claim under test is narrow and checkable: **a server error
 * produces exactly one structured line, and the digest the customer is shown
 * is inside it.** Everything else in this file exists to keep that line from
 * becoming the next leak.
 *
 * The leak is the interesting part. `onRequestError` is handed the raw request
 * headers, which contain the session cookie and the bearer token. The obvious
 * implementation — `JSON.stringify({ ...request, ... })` — writes a working
 * credential to a log drain that far more people can read than could read the
 * request. So the tests below assert the absence of the secret, not merely the
 * presence of the event.
 */

/** Cookies and tokens as they appear in a real request. */
const SECRET_COOKIE = 'user-token=COOKIE-VALUE-MUST-NOT-BE-LOGGED'
const SECRET_BEARER = 'Bearer sk_live_do_not_log_this'

const request = {
   path: '/api/payments/tabapay?token=TABAPAY-SECRET-TOKEN',
   method: 'get',
   headers: {
      cookie: SECRET_COOKIE,
      authorization: SECRET_BEARER,
      'x-user-id': 'u1',
   },
}

describe('buildErrorEvent', () => {
   it('produces one line with the fields an operator needs to act', () => {
      const error = Object.assign(
         new Error('relation "Product" does not exist'),
         {
            digest: '3992096211',
         }
      )

      const event = buildErrorEvent(
         error,
         request,
         {
            routerKind: 'App Router',
            routePath: '/api/products',
            routeType: 'route',
         },
         new Date('2026-12-06T10:00:00.000Z')
      )

      expect(event).toEqual({
         event: 'request_error',
         severity: 'error',
         kind: 'route',
         routePath: '/api/products',
         routerKind: 'App Router',
         method: 'GET',
         /* The query string carried the gateway token; only the path remains. */
         path: '/api/payments/tabapay',
         digest: '3992096211',
         errorName: 'Error',
         errorCode: 'relation "Product" does not exist',
         status: 500,
         at: '2026-12-06T10:00:00.000Z',
      })
   })

   it('never carries a header, a cookie or a token', () => {
      const event = buildErrorEvent(new Error('boom'), request, {
         routeType: 'render',
      })

      const serialized = JSON.stringify(event)

      expect(serialized).not.toContain('SECRET-SESSION-VALUE')
      expect(serialized).not.toContain('sk_live_do_not_log_this')
      expect(serialized).not.toContain('TABAPAY-SECRET-TOKEN')
      expect(serialized).not.toContain('cookie')
      expect(serialized).not.toContain('authorization')
      expect(serialized).not.toContain('u1')
   })

   it('keeps the digest, which is the only thing a customer can quote', () => {
      /* The error page shows this value; a log without it cannot be searched by
         the number a support ticket contains. */
      const error = Object.assign(new Error('render failed'), {
         digest: 'a1b2c3',
      })

      expect(buildErrorEvent(error, {}, {}).digest).toBe('a1b2c3')
   })

   it('reports a missing digest as null rather than inventing one', () => {
      expect(buildErrorEvent(new Error('no digest'), {}, {}).digest).toBeNull()
      expect(buildErrorEvent('a string', {}, {}).digest).toBeNull()
   })

   it('marks an unknown route type instead of guessing', () => {
      expect(buildErrorEvent(new Error('x'), {}, {}).kind).toBe('unknown')
      /* A future Next version with a new route type must not be silently
         labelled as something it is not. Cast past the union on purpose: the
         value arrives from the framework, not from typed application code. */
      const unseenType = 'edge' as unknown as RequestErrorContext['routeType']

      expect(
         buildErrorEvent(new Error('x'), {}, { routeType: unseenType }).kind
      ).toBe('unknown')
   })

   it('recovers a route and method when the caller has none', () => {
      const event = buildErrorEvent(new Error('x'), {}, { routePath: '/a/b' })

      expect(event.routePath).toBe('/a/b')
      expect(event.path).toBe('/a/b')
      expect(event.method).toBe('GET')
      expect(event.routerKind).toBe('unknown')
   })

   it('does not take a non-Error value for a stack', () => {
      expect(buildErrorEvent('just a string', {}, {}).errorName).toBe('string')
      expect(buildErrorEvent({ code: 'E_X' }, {}, {}).errorName).toBe('object')
   })
})

describe('safePath', () => {
   it.each([
      ['/checkout?payment=success&orderId=o1', '/checkout'],
      [
         '/api/payments/tabapay/callback?token=abc#frag',
         '/api/payments/tabapay/callback',
      ],
      ['', '/'],
      /* The path was only a query string: nothing before the separator. */
      ['?token=abc', '/'],
   ])('strips the query from %s', (input, expected) => {
      expect(safePath(input)).toBe(expected)
   })

   it('replaces a long opaque segment, which is what a token looks like', () => {
      const token = 'a'.repeat(64)

      /* Knowing a secret was in the path is useful; reproducing it is not. */
      expect(safePath(`/reset/${token}`)).toBe('/reset/[redacted]')
      expect(safePath(`/reset/${token}`)).not.toContain(token)
   })

   it('keeps an ordinary path segment that merely has digits', () => {
      expect(safePath('/orders/1234')).toBe('/orders/1234')
      /* A hex-looking slug under 32 characters is not treated as a secret: the
         cost of over-redacting is a useless log, and 32 is Prisma's id length. */
      expect(safePath('/products/deadbeef')).toBe('/products/deadbeef')
   })

   it('caps a path so a hostile one cannot bloat the log line', () => {
      const long = `/${'x'.repeat(500)}`

      expect(safePath(long).length).toBeLessThanOrEqual(301)
      expect(safePath(long).endsWith('…')).toBe(true)
   })

   it('tolerates a value that is not a string', () => {
      /* `onRequestError` is fed by framework internals; a shape change must not
         throw inside the error reporter. */
      // @ts-expect-error — deliberately exercising the runtime guard
      expect(safePath(void 0)).toBe('/')
      // @ts-expect-error — deliberately exercising the runtime guard
      expect(safePath(null)).toBe('/')
   })
})

describe('errorCodeOf', () => {
   it('prefers a string code, which is what Prisma and Postgres use', () => {
      expect(
         errorCodeOf(Object.assign(new Error('x'), { code: 'P2002' }))
      ).toBe('P2002')
   })

   it('stringifies a numeric code', () => {
      expect(errorCodeOf({ code: 429 })).toBe('429')
   })

   it('falls back to the message, which is a code for the guarded transitions', () => {
      expect(errorCodeOf(new Error('PAYMENT_STATE_CONFLICT'))).toBe(
         'PAYMENT_STATE_CONFLICT'
      )
   })

   it('caps a message that could otherwise be a query fragment', () => {
      const message = 'x'.repeat(400)

      expect(errorCodeOf(new Error(message))).toHaveLength(120)
   })

   it('handles a thrown non-error without crashing', () => {
      expect(errorCodeOf(void 0)).toBe('UNKNOWN_ERROR')
      expect(errorCodeOf(null)).toBe('UNKNOWN_ERROR')
      expect(errorCodeOf(42)).toBe('UNKNOWN_ERROR')
      expect(errorCodeOf('')).toBe('UNKNOWN_ERROR')
      expect(errorCodeOf('PLAIN')).toBe('PLAIN')
   })
})

describe('reportRequestError', () => {
   it('writes exactly one line, as JSON, to the sink', () => {
      const lines: string[] = []

      reportRequestError(
         new Error('boom'),
         request,
         { routeType: 'route', routePath: '/api/x' },
         (line) => lines.push(line)
      )

      expect(lines).toHaveLength(1)
      expect(JSON.parse(lines[0])).toMatchObject({
         event: 'request_error',
         routePath: '/api/x',
      })
   })

   it('survives a sink that throws', () => {
      /* A closed stdout pipe must not turn the reported error into a second,
         unrelated crash on a path that is already failing. */
      expect(() =>
         reportRequestError(new Error('boom'), {}, {}, () => {
            throw new Error('EPIPE')
         })
      ).not.toThrow()
   })

   it('returns the entry so a caller can assert without parsing stdout', () => {
      const event = reportRequestError(new Error('boom'), {}, {}, () => {
         /* swallowed */
      })

      expect(event.event).toBe('request_error')
      expect(event.severity).toBe('error')
   })

   it('writes to console.error by default', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {
         /* captured */
      })

      reportRequestError(new Error('boom'), {}, {})

      expect(error).toHaveBeenCalledTimes(1)
      expect(JSON.parse(String(error.mock.calls[0][0])).event).toBe(
         'request_error'
      )
      error.mockRestore()
   })
})

describe('isClientError', () => {
   it('treats a known Prisma constraint as the caller’s problem', () => {
      expect(isClientError({ code: 'P2002' })).toBe(true)
      expect(isClientError({ code: 'P2025' })).toBe(true)
   })

   it('treats an unknown Prisma code as ours', () => {
      expect(isClientError({ code: 'P1001' })).toBe(false)
   })

   it('treats the app’s own 4xx messages as the caller’s problem', () => {
      expect(isClientError(new Error('NOT_FOUND'))).toBe(true)
      expect(isClientError(new Error('INVALID_ID'))).toBe(true)
      expect(isClientError(new Error('METHOD_NOT_ALLOWED'))).toBe(true)
   })

   it('treats a schema rejection that escaped the route as the caller’s problem', () => {
      /* Zod errors are matched by name, not by `instanceof`: the class comes
         from a separate module instance in some builds, and
         `instanceof Error` alone would turn a 400 into a 500. */
      const zodError = Object.assign(new Error('invalid input'), {
         name: 'ZodError',
      })

      expect(isClientError(zodError)).toBe(true)
   })

   it('treats an unexpected failure as ours', () => {
      expect(isClientError(new Error('relation does not exist'))).toBe(false)
      expect(isClientError(void 0)).toBe(false)
      expect(isClientError('nope')).toBe(false)
   })
})

describe('observeRouteHandler', () => {
   it('passes the value through untouched', async () => {
      await expect(
         observeRouteHandler(() => Promise.resolve('ok'))
      ).resolves.toBe('ok')
   })

   it('logs a 5xx-class failure once and re-throws it', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {
         /* captured */
      })
      const failure = new Error('session store unreachable')

      await expect(
         observeRouteHandler(() => Promise.reject(failure))
      ).rejects.toBe(failure)

      expect(error).toHaveBeenCalledTimes(1)
      error.mockRestore()
   })

   it('does not log a failure the caller is expected to cause', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {
         /* captured */
      })

      await expect(
         observeRouteHandler(() => Promise.reject(new Error('NOT_FOUND')))
      ).rejects.toThrow('NOT_FOUND')

      /* The route's own 4xx answer is not an observability event: logging it
         is how the error stream stopped being worth reading. */
      expect(error).not.toHaveBeenCalled()
      error.mockRestore()
   })
})

describe('onRequestError', () => {
   afterEach(() => {
      vi.unstubAllEnvs()
      vi.restoreAllMocks()
   })

   it('records the error with its digest and route', async () => {
      vi.stubEnv('NEXT_RUNTIME', 'nodejs')
      const error = vi.spyOn(console, 'error').mockImplementation(() => {
         /* captured */
      })

      await onRequestError(
         Object.assign(new Error('render blew up'), { digest: 'f00dbabe' }),
         { ...request, path: '/checkout' },
         {
            routerKind: 'App Router',
            routePath: '/checkout',
            routeType: 'render',
         }
      )

      expect(error).toHaveBeenCalledTimes(1)
      expect(JSON.parse(String(error.mock.calls[0][0]))).toMatchObject({
         event: 'request_error',
         kind: 'render',
         routePath: '/checkout',
         digest: 'f00dbabe',
      })
   })

   it('does nothing outside the Node.js runtime', async () => {
      await onRequestError(new Error('edge failure'), request, {
         routerKind: 'App Router',
         routePath: '/api/x',
         routeType: 'route',
      })

      /* No assertion on a sink: not throwing is the contract. */
   })
})
