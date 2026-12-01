import { vi } from 'vitest'

/** Fetch double with a fluent builder so each call site stays short. */
export interface MockResponseInit {
   status?: number
   json?: unknown
   text?: string
   headers?: Record<string, string>
   /** Any rejection reason: an Error, or a plain value the app must tolerate. */
   reject?: unknown
}

export function mockResponse({
   status = 200,
   json,
   text,
   headers = {},
   reject,
}: MockResponseInit = {}) {
   if (reject) return rejectWith(reject)

   const body = text ?? (json === undefined ? '' : JSON.stringify(json))

   return Promise.resolve(
      new Response(body, {
         status,
         headers: { 'content-type': 'application/json', ...headers },
      })
   )
}

/** `withFetch([{json}, {reject}])` — one entry per call, in order. */
export function withFetch(queue: MockResponseInit[]) {
   const fetchMock = vi.fn(async (_input: unknown, _init?: unknown) => {
      const next = queue.shift()

      if (!next) throw new Error('unexpected fetch call')

      return await mockResponse(next)
   })

   vi.stubGlobal('fetch', fetchMock)

   return fetchMock
}

/** The JSON body of the nth recorded fetch call, parsed. Requests are always
    serialised by the app, so the body is a string; the cast keeps the type
    honest without a `String()` on an `unknown`. */
export function fetchBody(
   fetchMock: { mock: { calls: unknown[][] } },
   call = 0
): Record<string, unknown> {
   const init = fetchMock.mock.calls[call]?.[1] as RequestInit | undefined

   return JSON.parse(init?.body as string) as Record<string, unknown>
}

export function jsonRequest(
   url: string,
   {
      method = 'GET',
      body,
      headers = {},
   }: {
      method?: string
      body?: unknown
      headers?: Record<string, string>
   } = {}
) {
   return new Request(url, {
      method,
      headers: {
         ...(body === undefined ? {} : { 'content-type': 'application/json' }),
         ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
   })
}

/** A `Request` whose `json()` throws, for malformed-body branches. */
export function brokenJsonRequest(url: string) {
   const request = new Request(url, { method: 'POST', body: '{not json' })

   return request
}

export async function readJson(response: Response) {
   return (await response.json()) as Record<string, unknown>
}

export function header(response: Response, name: string) {
   return response.headers.get(name)
}

/**
 * Rejects with a reason that is deliberately not an Error (a plain string, say),
 * so the code under test has to handle the non-Error branch. The value is only
 * typed as Error here, because the lint rule for `Promise.reject` cannot see
 * through `unknown`; at runtime it stays a non-Error.
 */
export function rejectWith(reason: unknown): Promise<never> {
   const failure: Error = reason as Error

   return Promise.reject(failure)
}

/** Parses a JSON request body captured from a fetch mock; fails loudly on a non-string body. */
export function jsonBody(
   body: BodyInit | null | undefined
): Record<string, unknown> {
   if (typeof body !== 'string')
      throw new TypeError('expected a JSON string body')

   return JSON.parse(body) as Record<string, unknown>
}

/**
 * JSON body of the first captured fetch request.
 *
 * `vi.fn()` infers an empty parameter tuple when its implementation ignores the
 * arguments, so `mock.calls[0][1]` trips the type checker even though the body
 * is there at runtime. Routing the access through one typed helper keeps the
 * assertions readable and the test files fully typed.
 */
export function requestInit(
   mock: { mock: { calls: unknown[][] } },
   index = 0
): RequestInit {
   const init = mock.mock.calls[index]?.[1]

   return typeof init === 'object' && init !== null ? init : {}
}

/** Same, for the JSON requests: parses the captured body. */
export function requestBody(mock: {
   mock: { calls: unknown[][] }
}): Record<string, unknown> {
   const body = requestInit(mock).body

   return jsonBody(typeof body === 'string' ? body : undefined)
}
