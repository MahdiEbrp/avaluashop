export const USER = { 'X-USER-ID': 'user-1' }
/* Admin routes need the role the proxy stamps from a verified admin token. */
export const ADMIN = { 'X-USER-ID': 'owner-1', 'X-USER-ROLE': 'admin' }

export const json = (body: unknown, headers: Record<string, string> = {}) =>
   new Request('http://localhost/api/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
   })

export const get = (
   headers: Record<string, string> = {},
   url = 'http://localhost/api/test'
) => new Request(url, { headers })

/* Route handlers declare their params shape (`Promise<{ bannerId: string }>`),
   so the helper is generic and infers from the call site. */
export const call = <T extends Record<string, string>>(params: T) => ({
   params: Promise.resolve(params),
})

export const bodyOf = async (response: Response) =>
   (await response.json()) as never

export const statusOf = async (pending: Promise<Response>) => {
   const response = await pending
   return response.status
}

/** Silence the route handlers' error logging; failures are asserted on status. */
export function silenceConsole() {
   vi.spyOn(console, 'error').mockImplementation(() => {
      /* noop */
   })
}

export { prismaMock } from '../support/db'

/**
 * Answer `user.findUnique` per caller, not globally.
 *
 * Since the permission gate reads `User` on every admin request, the gate and
 * the route body hit the same delegate. `mockResolvedValue(x)` answers both, so
 * a test about a missing user gets its 404 from the *gate* instead — 403, and
 * the assertion fails for a reason that has nothing to do with the route.
 *
 * `body` is what the route's own read returns; the gate always gets a live
 * owner. The two are distinguishable because the gate is the only caller that
 * selects `roles`.
 */
export function mockUserReads(
   /* `PrismaMock` itself, not a structural stand-in: `TableMock` is a
      `Record<string, Mock>` and a hand-written shape for two of its methods
      does not accept it. */
   prismaMock: typeof import('../support/db').prismaMock,
   body: unknown,
   /* The id the gate should report. It has to match the `X-USER-ID` the test
      sends, because several routes compare the actor against the id in the URL
      and answer 403 when they differ — a mismatch there looks like a
      permission failure but is really a fixture that disagreed with itself. */
   actorId = 'owner-1'
) {
   const answer = (args: unknown) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)
         ?.select
      if (select && 'roles' in select)
         return Promise.resolve({
            id: actorId,
            isActive: true,
            roles: [{ roleId: 'owner' }],
         })
      return Promise.resolve(body)
   }
   /* Both delegates, but only `findUnique` may answer the gate with a canned
      administrator. A route's own `findFirst` must see `body`, otherwise a
      fixture written for the body (an email, say) is served back to a
      comparison that expects an id. */
   prismaMock.user.findUnique.mockImplementation(answer)
   prismaMock.user.findFirst?.mockImplementation(() => Promise.resolve(body))
}
