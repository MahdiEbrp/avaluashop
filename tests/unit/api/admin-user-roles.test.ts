/**
 * `PATCH /api/admin/users/[id]/roles` — the privilege boundary.
 *
 * Every other admin route changes what someone sees. This one changes what they
 * can do, so the tests are the four rules from the route's header comment, each
 * with the failure it prevents: self-promotion, an `admin` minting an `admin`, a
 * missing re-auth, and a stale token keeping the old powers.
 */
import { GET, PATCH } from '@/app/api/admin/users/[userId]/roles/route'

import { ADMIN, json, prismaMock, silenceConsole, statusOf } from './helpers'

/* The acting owner. `X-USER-ROLE` is the token's stamp — every admin request
   carries `admin` there, whatever the account's organisation roles are — and
   the org roles come from the `userRole` read. A session without the stamp is
   not an admin request at all, which is the first 403 in every route. */
const OWNER = { 'X-USER-ID': 'owner-1', 'X-USER-ROLE': 'admin' }

type Session = Record<string, string>

const verifyPassword = vi.hoisted(() => vi.fn())
const revoke = vi.hoisted(() => vi.fn())
const consumeAll = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))
vi.mock('@/lib/session-store', () => ({ revokeSubjectSessions: revoke }))
vi.mock('@/lib/password', () => ({ verifyPassword, hashPassword: vi.fn() }))
vi.mock('@/lib/rate-limit', async (original) => ({
   ...(await original<typeof import('@/lib/rate-limit')>()),
   consumeAll,
   clientIp: () => '127.0.0.1',
}))

const tx = {
   userRole: { deleteMany: vi.fn(), createMany: vi.fn() },
   auditLog: { create: vi.fn() },
}

/** The target's current roles. */
let targetRoles: string[] = ['support']
/** The actor's roles, read by the gate when `roleId` is selected. */
let actorRoles: string[] = ['owner']

const call = (
   method: 'GET' | 'PATCH',
   body?: unknown,
   session: Session = OWNER,
   userId = 'u-target'
) =>
   method === 'GET'
      ? GET(new Request(`https://localhost/api/admin/users/${userId}/roles`, { headers: session }), {
           params: Promise.resolve({ userId }),
        })
      : PATCH(json(body ?? {}, session), { params: Promise.resolve({ userId }) })

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   consumeAll.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
   verifyPassword.mockResolvedValue(true)
   revoke.mockResolvedValue(null)
   targetRoles = ['support']
   actorRoles = ['owner']

   prismaMock.$transaction.mockImplementation(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)
   )
   tx.userRole.deleteMany.mockResolvedValue({ count: 1 })
   tx.userRole.createMany.mockResolvedValue({ count: 1 })
   tx.auditLog.create.mockResolvedValue({ id: 'log1' })
   /* Answer from the requested ids: a fixed return makes every multi-role
      change look like it named a role that does not exist. */
   prismaMock.role.findMany.mockImplementation((args: unknown) => {
      const ids = (args as { where?: { id?: { in?: string[] } } })?.where?.id?.in ?? []
      const known = new Set(['owner', 'admin', 'sales', 'catalog', 'support'])
      return Promise.resolve(
         ids.filter((id) => known.has(id)).map((id) => ({ id }))
      )
   })

   prismaMock.user.findUnique.mockImplementation((args: unknown) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)?.select
      if (select && 'isActive' in select)
         return Promise.resolve({ id: 'owner-1', isActive: true, roles: [{ roleId: actorRoles[0] }] })
      if (select && 'passwordHash' in select)
         return Promise.resolve({
            id: 'u-target',
            passwordHash: 'HASHED_B',
            roles: targetRoles.map((roleId) => ({ roleId })),
         })
      return Promise.resolve({
         id: 'u-target',
         roles: [{ role: { id: 'support', labelKey: 'role_support', rank: 40 } }],
      })
   })

   prismaMock.userRole.findMany.mockImplementation(() =>
      Promise.resolve(actorRoles.map((roleId) => ({ roleId })))
   )
})

describe('reading roles', () => {
   it('returns the ids and the labels', async () => {
      const response = await call('GET')

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ userId: 'u-target', roleIds: ['support'] })
      )
   })
})

describe('changing roles', () => {
   it('refuses a role that cannot touch users at all', async () => {
      /* `sales` has no `users` grant, so the section gate answers before the
         ownership check — the stronger of the two refusals. */
      actorRoles = ['sales']
      const response = await call('PATCH', { roleIds: ['admin'], password: 'x' }, ADMIN)

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'FORBIDDEN' })
      )
      expect(tx.userRole.deleteMany).not.toHaveBeenCalled()
   })

   it('refuses changing your own roles, password or not', async () => {
      const response = await call(
         'PATCH',
         { roleIds: ['admin'], password: 'correct' },
         OWNER,
         'owner-1'
      )

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'SELF_ROLE_CHANGE' })
      )
   })

   it('refuses a role ranked above the caller', async () => {
      /* `admin` is 80, `owner` 100: an owner may grant either, but the reverse
         is what this asserts — a lower-ranked actor reaching up. */
      actorRoles = ['admin']
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)?.select
         if (select && 'isActive' in select)
            return Promise.resolve({ id: 'owner-1', isActive: true, roles: [{ roleId: 'admin' }] })
         return Promise.resolve({ id: 'u-target', passwordHash: 'h', roles: [] })
      })

      const response = await call(
         'PATCH',
         { roleIds: ['owner'], password: 'x' },
         ADMIN
      )

      /* The owner-only gate fires first here, which is the stronger guarantee;
         the point is that the request never reaches a write. */
      expect(response.status).toBe(403)
      expect(tx.userRole.createMany).not.toHaveBeenCalled()
   })

   it('refuses without the re-authentication password', async () => {
      verifyPassword.mockResolvedValue(false)

      const response = await call('PATCH', { roleIds: ['admin'], password: 'wrong' })

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'REAUTH_FAILED' })
      )
      expect(tx.userRole.createMany).not.toHaveBeenCalled()
   })

   it('asks an OTP-only account to set a password before re-authenticating', async () => {
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)?.select
         if (select && 'isActive' in select)
            return Promise.resolve({ id: 'owner-1', isActive: true, roles: [{ roleId: 'owner' }] })
         return Promise.resolve({ id: 'u-target', passwordHash: null, roles: [] })
      })

      const response = await call('PATCH', { roleIds: ['admin'], password: 'x' })

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'REAUTH_PASSWORD_REQUIRED' })
      )
   })

   it('replaces the roles, records the diff, and revokes the old tokens', async () => {
      const response = await call('PATCH', {
         roleIds: ['admin', 'sales'],
         password: 'correct',
      })

      expect(response.status).toBe(200)
      expect(tx.userRole.deleteMany).toHaveBeenCalledWith({
         where: { userId: 'u-target' },
      })
      expect(tx.userRole.createMany).toHaveBeenCalledWith({
         data: [
            { userId: 'u-target', roleId: 'admin' },
            { userId: 'u-target', roleId: 'sales' },
         ],
      })
      expect(tx.auditLog.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ action: 'ROLE_CHANGE' }),
         })
      )
      /* A token minted under the old roles must not keep them. */
      expect(revoke).toHaveBeenCalledWith('admin', 'u-target')
   })

   it('treats the same set in a different order as no change', async () => {
      targetRoles = ['admin', 'sales']

      const response = await call('PATCH', {
         roleIds: ['sales', 'admin'],
         password: 'correct',
      })

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'ROLES_UNCHANGED' })
      )
      expect(tx.userRole.deleteMany).not.toHaveBeenCalled()
   })

   it('rejects a role the matrix does not know, naming the field', async () => {
      /* The enum *is* the allow-list: an id the code grants nothing for never
         reaches the role table, so no write is planned at all. */
      const response = await call('PATCH', {
         roleIds: ['sales', 'mystery'],
         password: 'correct',
      })

      expect(response.status).toBe(400)
      const payload = (await response.json()) as {
         message: string
         errors: { fieldErrors: Record<string, string[]> }
      }
      expect(payload.message).toBe('INVALID_ROLES')
      expect(payload.errors.fieldErrors).toHaveProperty('roleIds')
      expect(tx.userRole.createMany).not.toHaveBeenCalled()
   })

   it('refuses a role id the code does not know at all', async () => {
      expect(
         await statusOf(
            call('PATCH', { roleIds: ['not-a-role'], password: 'correct' })
         )
      ).toBe(400)
   })

   it('throttles repeated password guesses', async () => {
      consumeAll.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })

      expect(
         await statusOf(call('PATCH', { roleIds: ['admin'], password: 'x' }))
      ).toBe(429)
   })

   /* The two identity-based refusals share a shape — one code, one status, and
      a reason that must not be the other one. A table keeps them side by side,
      which is how the guard order is easiest to check. */
   it.each([
      {
         name: 'refuses the primary owner, whatever the ranking says',
         reason: 'an installation with no untouched owner has none to recover with',
         arrange: () => {
            prismaMock.installationState.findUnique.mockResolvedValue({
               primaryOwnerId: 'u-target',
            })
         },
         roleIds: ['support'],
         message: 'PRIMARY_OWNER_IMMUTABLE',
      },
      {
         name: 'refuses a non-owner minting an administrator',
         reason: '`admin` minting `admin` is a second owner by another name',
         arrange: () => {
            actorRoles = ['admin']
         },
         roleIds: ['admin'],
         message: 'OWNER_ONLY',
      },
   ])('$name', async ({ arrange, roleIds, message, reason }) => {
      expect(reason).toBeTruthy()
      arrange()

      const response = await call('PATCH', { roleIds, password: 'correct' })

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message })
      )
   })

   it('refuses an actor who lacks `users:write` to reach the ranking at all', async () => {
      /* `sales` may not write users, so the refusal comes from the permission
         gate, not the ranking. Worth pinning: it is the order that keeps the
         ranking from being the first thing a weak session learns. */
      actorRoles = ['sales']

      const response = await call('PATCH', {
         roleIds: ['owner'],
         password: 'correct',
      })

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'FORBIDDEN' })
      )
   })

   it('refuses a second administrator minting a peer', async () => {
      /* An `admin` holds `users:write`, so it reaches the ranking — and the
         owner-only check is what turns it away. */
      actorRoles = ['admin']

      const response = await call('PATCH', {
         roleIds: ['admin'],
         password: 'correct',
      })

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'OWNER_ONLY' })
      )
   })

   it('answers 400 for a body that is not JSON', async () => {
      const response = await PATCH(
         new Request('https://localhost/x', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', ...ADMIN },
            body: 'not json',
         }),
         { params: Promise.resolve({ userId: 'u-target' }) }
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'INVALID_ROLES' })
      )
   })

   it('answers 500 rather than a silent success when the write fails', async () => {
      tx.userRole.createMany.mockRejectedValue(new Error('deadlock'))

      expect(
         await statusOf(call('PATCH', { roleIds: ['sales'], password: 'correct' }))
      ).toBe(500)
   })

   it('answers 403 on GET without a session', async () => {
      /* The read path has its own guard: the write path's test does not cover
         it, and a GET that answers with the whole role list to anyone is the
         leak the second `requirePermission` exists to stop. */
      const response = await GET(
         new Request('https://localhost/x', { headers: { 'X-USER-ID': 'x' } }),
         { params: Promise.resolve({ userId: 'u-target' }) }
      )

      expect(response.status).toBe(403)
   })

   it('answers 404 for a GET of a missing account', async () => {
      /* The account row is the body of the response; without it the route has
         nothing to say but 404. */
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'isActive' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         return Promise.resolve(null)
      })

      const response = await call('GET')

      expect(response.status).toBe(404)
   })

   it('answers 404 for a PATCH of a missing account', async () => {
      /* The gate passed and the rules allowed it; the row is gone. */
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'isActive' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         return Promise.resolve(null)
      })

      const response = await call('PATCH', {
         roleIds: ['support'],
         password: 'correct',
      })

      expect(response.status).toBe(404)
   })

   it('names a role id the matrix knows but the table does not', async () => {
      /* `catalog` passes the enum; the `Role` row is missing because a
         half-applied migration left the lookup table short. The named 400 says
         so; the foreign key would have said P2003. */
      prismaMock.role.findMany.mockResolvedValue([])

      const response = await call('PATCH', {
         roleIds: ['catalog'],
         password: 'correct',
      })

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'UNKNOWN_ROLE' })
      )
   })
})
