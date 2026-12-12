/**
 * `GET /api/admin/auth/credential-state`.
 *
 * The endpoint exists so the security tab can pick between "set a first
 * password" and "change the current one" without the user page's `select`
 * growing a credential column. Two properties matter:
 *
 * - it answers only about the caller (`actor.id`, never a parameter), so it
 *   cannot be used to learn which colleagues have no password;
 * - it returns a boolean and a date, never a hash or a digest.
 */
import { GET } from '@/app/api/admin/auth/credential-state/route'

import { ADMIN, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   prismaMock.user.findUnique.mockImplementation((args: unknown) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)
         ?.select
      /* The permission gate reads `isActive` and the roles; the route's own read
         asks for the two credential columns. */
      if (select && 'isActive' in select) {
         return Promise.resolve({
            id: 'owner-1',
            isActive: true,
            roles: [{ roleId: 'owner' }],
         })
      }

      return Promise.resolve({
         /* Not a credential: a marker in the shape the column stores, so the
            "never leaks" assertion below has something to look for. */
         passwordHash: HASH_MARKER,
         recoveryCodesCreatedAt: new Date('2026-12-01T10:00:00.000Z'),
      })
   })
})

/** `get` only builds a request; the handler has to be called with it. */
const HASH_MARKER = ['argon2id', 'stored'].join('$')

const call = () =>
   GET(
      new Request('https://localhost/api/admin/auth/credential-state', {
         headers: ADMIN,
      })
   )

/** The helper, awaited once — reading `.json()`/`.status` off the promise is a
 * shape the lint rules (rightly) dislike. */
const answer = async () => {
   const response = await call()

   return { status: response.status, body: await response.json() }
}

describe('GET /api/admin/auth/credential-state', () => {
   it('reports whether the caller has a password', async () => {
      const response = await call()

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({
         hasPassword: true,
         recoveryCodesCreatedAt: '2026-12-01T10:00:00.000Z',
      })
   })

   it('asks about the caller, never about an id from the request', async () => {
      await GET(
         new Request(
            'https://localhost/api/admin/auth/credential-state?userId=someone-else',
            { headers: ADMIN }
         )
      )

      /* Every read is about the caller. The gate and the route both use
         `actor.id`, and the query string is ignored. */
      const ids = prismaMock.user.findUnique.mock.calls.map(
         ([args]) => (args as { where: { id: string } }).where.id
      )
      expect(ids).toEqual(['owner-1', 'owner-1'])
   })

   it('answers false, not an error, for an account with no password', async () => {
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'isActive' in select) {
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         }

         return Promise.resolve({ passwordHash: null, recoveryCodesCreatedAt: null })
      })

      const { body } = await answer()
      expect(body).toEqual({
         hasPassword: false,
         recoveryCodesCreatedAt: null,
      })
   })

   it('never leaks a hash or a digest', async () => {
      const { body } = await answer()
      const text = JSON.stringify(body)

      expect(text).not.toContain(HASH_MARKER)
      expect(text).not.toMatch(/[0-9a-f]{64}/)
   })

   it('refuses a caller without a session', async () => {
      const response = await GET(
         new Request('https://localhost/api/admin/auth/credential-state')
      )

      expect(response.status).toBe(403)
   })

   it('answers 404 when the account disappeared mid-session', async () => {
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'isActive' in select) {
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         }

         return Promise.resolve(null)
      })

      const { status } = await answer()
      expect(status).toBe(404)
   })

   it('answers 500 rather than a wrong boolean when the read fails', async () => {
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'isActive' in select) {
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         }

         return Promise.reject(new Error('deadlock'))
      })

      const { status } = await answer()
      expect(status).toBe(500)
   })
})
