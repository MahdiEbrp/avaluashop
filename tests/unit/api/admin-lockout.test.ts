/**
 * `DELETE` / ban on an account that can reach `settings`.
 *
 * The rules themselves are unit-tested in `lib/access-rules.test.ts`; this file
 * checks that the two routes *use* them, because a rule nobody calls is a
 * comment. The cases are the two ways a shop loses its panel: deleting the
 * primary owner, and removing the last account that can restore anyone.
 */
import { DELETE, PATCH } from '@/app/api/admin/users/[userId]/route'

import { ADMIN, call, get, json, prismaMock, silenceConsole } from './helpers'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))
vi.mock('@/lib/session-store', () => ({ revokeSubjectSessions: vi.fn() }))

const tx = {
   user: { delete: vi.fn(), update: vi.fn() },
   auditLog: { create: vi.fn() },
}

/** The gate answers `owner-1`; the target reads answer from here. */
function setup(options: {
   roleIds?: string[]
   primaryOwnerId?: string | null
   otherOwners?: number
}) {
   const { roleIds = ['support'], primaryOwnerId = 'u-primary', otherOwners = 1 } = options

   prismaMock.user.findUnique.mockImplementation((args: unknown) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)?.select
      if (select && 'isActive' in select)
         return Promise.resolve({
            id: 'owner-1',
            isActive: true,
            roles: [{ roleId: 'owner' }],
         })
      return Promise.resolve({ id: 'u-target' })
   })
   prismaMock.userRole.findMany.mockResolvedValue(
      roleIds.map((roleId) => ({ roleId }))
   )
   prismaMock.installationState.findUnique.mockResolvedValue({ primaryOwnerId })
   prismaMock.userRole.count.mockResolvedValue(otherOwners)
   prismaMock.order.count.mockResolvedValue(0)
}

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   prismaMock.$transaction.mockImplementation(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)
   )
   tx.user.delete.mockResolvedValue({ id: 'u-target', email: null, phone: null })
   tx.user.update.mockResolvedValue({ id: 'u-target', isBanned: true })
   tx.auditLog.create.mockResolvedValue({ id: 'log1' })
})

describe('deleting an owner', () => {
   it('refuses the primary owner', async () => {
      setup({ roleIds: ['owner'], primaryOwnerId: 'u-target' })

      const response = await DELETE(get(ADMIN), call({ userId: 'u-target' }))

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'PRIMARY_OWNER_IMMUTABLE' })
      )
      expect(tx.user.delete).not.toHaveBeenCalled()
   })

   it('refuses the last owner with a conflict, not a permission error', async () => {
      /* The caller *may* delete users; the state is what stops this one. 409
         says "add another owner first", which is actionable. */
      setup({ roleIds: ['owner'], otherOwners: 0 })

      const response = await DELETE(get(ADMIN), call({ userId: 'u-target' }))

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'LAST_OWNER' })
      )
      expect(tx.user.delete).not.toHaveBeenCalled()
   })

   it('deletes a plain administrator and records it', async () => {
      setup({ roleIds: ['admin'] })

      const response = await DELETE(get(ADMIN), call({ userId: 'u-target' }))

      expect(response.status).toBe(200)
      expect(tx.user.delete).toHaveBeenCalled()
      expect(tx.auditLog.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ action: 'USER_DELETE' }),
         })
      )
   })

   it('still deletes a customer, who holds no roles at all', async () => {
      /* Every rule here is about staff. A customer row must not be caught by
         «the last owner» because a customer was never one. */
      setup({ roleIds: [] })

      const response = await DELETE(get(ADMIN), call({ userId: 'u-target' }))
      expect(response.status).toBe(200)
   })
})

describe('banning an owner', () => {
   it('refuses to ban the primary owner', async () => {
      setup({ roleIds: ['owner'], primaryOwnerId: 'u-target' })

      const response = await PATCH(
         json({ isBanned: true }, ADMIN),
         call({ userId: 'u-target' })
      )

      expect(response.status).toBe(403)
      expect(tx.user.update).not.toHaveBeenCalled()
   })

   it('refuses to ban the last owner', async () => {
      setup({ roleIds: ['owner'], otherOwners: 0 })

      const response = await PATCH(
         json({ isBanned: true }, ADMIN),
         call({ userId: 'u-target' })
      )
      expect(response.status).toBe(409)
   })

   it('does not run the lock-out rules for a rename', async () => {
      /* The rule is about taking access away. Renaming the primary owner is
         ordinary work and must not be refused. */
      setup({ roleIds: ['owner'], primaryOwnerId: 'u-target' })
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'roles' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         if (select && 'isBanned' in select)
            return Promise.resolve({
               name: 'Old',
               email: null,
               phone: null,
               isBanned: false,
            })
         return Promise.resolve({ id: 'u-target' })
      })

      const response = await PATCH(
         json({ name: 'New' }, ADMIN),
         call({ userId: 'u-target' })
      )

      expect(response.status).toBe(200)
   })
})
