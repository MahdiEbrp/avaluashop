/**
 * `POST /api/admin/users/[id]/revoke-sessions` — «خروج از همه».
 *
 * The panel cannot list a person's sessions (P6.1 needs an index nobody has
 * built), but it can invalidate all of them, and that is the action an operator
 * actually needs after a support call. The two rules worth testing are the
 * rank check and the self case: an administrator must not knock a higher rank
 * offline, but *must* be able to knock themselves offline.
 */
import { POST } from '@/app/api/admin/users/[userId]/revoke-sessions/route'

import { ADMIN, call, get, prismaMock, silenceConsole, statusOf } from './helpers'

const revoke = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))
vi.mock('@/lib/session-store', () => ({ revokeSubjectSessions: revoke }))

const tx = { auditLog: { create: vi.fn() } }

const target = (rank: number) => ({
   id: 'o-target',
   isCustomer: false,
   roles: [{ role: { rank } }],
})

const act = (userId = 'o-target') =>
   get(ADMIN, `https://localhost/api/admin/users/${userId}/revoke-sessions`)

/**
 * The gate reads `user.findUnique` too, so the target lookup has to be the
 * second answer rather than a blanket `mockResolvedValue`.
 */
let targetAnswer: unknown = null
const answerGateThenTarget = () => {
   prismaMock.user.findUnique.mockImplementation((args: unknown) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)
         ?.select
      if (select && 'isActive' in select)
         return Promise.resolve({
            id: 'owner-1',
            isActive: true,
            roles: [{ roleId: 'admin' }],
         })
      return Promise.resolve(targetAnswer)
   })
}

beforeEach(() => {
   targetAnswer = target(40)
   answerGateThenTarget()
   silenceConsole()
   vi.clearAllMocks()
   prismaMock.$transaction.mockImplementation(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)
   )
   tx.auditLog.create.mockResolvedValue({ id: 'log1' })
   revoke.mockResolvedValue(null)
   prismaMock.userRole.findMany.mockResolvedValue([{ role: { rank: 80 } }])
})

describe('revoke sessions', () => {
   it('refuses a caller without `users` write', async () => {
      expect(await statusOf(POST(get({}, 'https://localhost/x'), call({ userId: 'o1' })))).toBe(403)
      expect(revoke).not.toHaveBeenCalled()
   })

   it('answers 404 for an id that does not exist', async () => {
      targetAnswer = null

      expect(await statusOf(POST(act(), call({ userId: 'o-target' })))).toBe(404)
   })

   it('refuses a customer row, which has no admin sessions', async () => {
      targetAnswer = { id: 'u1', isCustomer: true, roles: [] }

      const response = await POST(act('u1'), call({ userId: 'u1' }))

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'NOT_AN_ADMINISTRATOR' })
      )
      expect(revoke).not.toHaveBeenCalled()
   })

   it('refuses a target ranked above the caller', async () => {
      targetAnswer = target(100)

      const response = await POST(act(), call({ userId: 'o-target' }))

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'RANK_TOO_HIGH' })
      )
      expect(revoke).not.toHaveBeenCalled()
   })

   it('revokes a lower-ranked administrator and records it', async () => {
      const response = await POST(act(), call({ userId: 'o-target' }))

      expect(response.status).toBe(200)
      expect(revoke).toHaveBeenCalledWith('admin', 'o-target')
      expect(tx.auditLog.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ action: 'SESSIONS_REVOKE' }),
         })
      )
   })

   it('lets an administrator revoke their own sessions, equal rank and all', async () => {
      /* The security tab's «خروج از همه» button is this exact call. The gate
         would otherwise refuse it when caller and target are the same rank. */
      targetAnswer = { ...target(80), id: 'owner-1' }

      const response = await POST(act('owner-1'), call({ userId: 'owner-1' }))

      expect(response.status).toBe(200)
      const body = (await response.json()) as { self: boolean }
      expect(body.self).toBe(true)
      expect(revoke).toHaveBeenCalledWith('admin', 'owner-1')
   })

   it('answers 500 rather than a silent success when the blocklist write fails', async () => {
      revoke.mockRejectedValue(new Error('redis down'))

      expect(await statusOf(POST(act(), call({ userId: 'o-target' })))).toBe(500)
   })
})
