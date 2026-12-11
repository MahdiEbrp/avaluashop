/**
 * `POST /api/admin/users/bulk`.
 *
 * The thing worth testing here is not that it bans people — it is that the
 * number it reports is honest. `updateMany` counts rows *matched*, which is why
 * an operator who was told «۴۰ حساب مسدود شد» when thirty were already banned
 * would draw the wrong conclusion about their own action. The route resolves the
 * ids first and reports only the rows whose flag actually moved.
 */
import { POST } from '@/app/api/admin/users/bulk/route'

import { ADMIN, json, prismaMock, silenceConsole } from './helpers'

const revoke = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))
vi.mock('@/lib/session-store', () => ({ revokeSubjectSessions: revoke }))

const tx = { user: { updateMany: vi.fn() }, auditLog: { create: vi.fn() } }

/** Rows the route will see. Each is a flag the action may flip. */
const rows = (rows: { id: string; isBanned?: boolean; isEmailVerified?: boolean }[]) => {
   prismaMock.user.findUnique.mockResolvedValue({
      id: 'owner-1',
      isActive: true,
      roles: [{ roleId: 'owner' }],
   })
   prismaMock.user.findMany.mockResolvedValue(
      rows.map((row) => ({
         isBanned: false,
         isEmailVerified: false,
         ...row,
      }))
   )
}

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   revoke.mockResolvedValue(null)
   prismaMock.$transaction.mockImplementation(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)
   )
   tx.user.updateMany.mockResolvedValue({ count: 2 })
   tx.auditLog.create.mockResolvedValue({ id: 'log1' })
   rows([{ id: 'u1' }, { id: 'u2' }])
})

describe('bulk actions', () => {
   it('refuses a caller without `users` write', async () => {
      const response = await POST(
         json({ ids: ['u1'], action: 'ban' }, { 'X-USER-ID': 'someone' })
      )

      expect(response.status).toBe(403)
      expect(tx.user.updateMany).not.toHaveBeenCalled()
   })

   it('refuses an action the route does not offer', async () => {
      /* There is no bulk delete, and the enum is where that decision lives. */
      const response = await POST(json({ ids: ['u1'], action: 'delete' }, ADMIN))
      expect(response.status).toBe(400)
   })

   it('refuses an empty selection', async () => {
      const response = await POST(json({ ids: [], action: 'ban' }, ADMIN))
      expect(response.status).toBe(400)
   })

   it('bans and reports only the rows that actually changed', async () => {
      rows([
         { id: 'u1', isBanned: false },
         { id: 'u2', isBanned: true },
      ])

      const response = await POST(
         json({ ids: ['u1', 'u2'], action: 'ban' }, ADMIN)
      )

      expect(response.status).toBe(200)
      await expect(response.json()).resolves.toEqual({ changed: 1, skipped: 1 })
      /* Only `u1` is written; rewriting `u2` would be a no-op row update. */
      expect(tx.user.updateMany).toHaveBeenCalledWith(
         expect.objectContaining({ where: { id: { in: ['u1'] } } })
      )
   })

   it('answers zero rather than writing when nothing would change', async () => {
      rows([{ id: 'u1', isBanned: true }])

      const response = await POST(json({ ids: ['u1'], action: 'ban' }, ADMIN))

      await expect(response.json()).resolves.toEqual({ changed: 0, skipped: 1 })
      expect(tx.user.updateMany).not.toHaveBeenCalled()
   })

   it('writes one audit row per changed account', async () => {
      rows([{ id: 'u1' }, { id: 'u2' }])

      await POST(json({ ids: ['u1', 'u2'], action: 'ban' }, ADMIN))

      expect(tx.auditLog.create).toHaveBeenCalledTimes(2)
      const entries: string[] = tx.auditLog.create.mock.calls.map(
         (call: unknown[]) => (call[0] as { data: { entityId: string } }).data.entityId
      )
      expect(entries.toSorted((a, b) => a.localeCompare(b))).toEqual(['u1', 'u2'])
   })

   it('drops duplicate ids before counting', async () => {
      /* A double-click in the bar must not turn one ban into two audit rows. */
      rows([{ id: 'u1' }])

      const response = await POST(
         json({ ids: ['u1', 'u1', 'u1'], action: 'ban' }, ADMIN)
      )

      await expect(response.json()).resolves.toEqual({ changed: 1, skipped: 0 })
   })

   it('revokes the sessions of the accounts it bans', async () => {
      rows([{ id: 'u1' }, { id: 'u2' }])

      await POST(json({ ids: ['u1', 'u2'], action: 'ban' }, ADMIN))

      expect(revoke).toHaveBeenCalledTimes(2)
   })

   it('does not touch sessions when only verifying', async () => {
      /* Verification is not an access change; signing the customer out of their
         storefront for it would be a surprise. */
      rows([{ id: 'u1' }])

      await POST(json({ ids: ['u1'], action: 'verify' }, ADMIN))

      expect(revoke).not.toHaveBeenCalled()
      expect(tx.user.updateMany).toHaveBeenCalledWith(
         expect.objectContaining({
            data: { isEmailVerified: true, isPhoneVerified: true },
         })
      )
   })

   it('answers 400 for a body that is not JSON', async () => {
      const response = await POST(
         new Request('https://localhost/x', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...ADMIN },
            body: 'not json',
         })
      )

      expect(response.status).toBe(400)
   })

   it('answers 500 rather than a silent success when the write fails', async () => {
      tx.user.updateMany.mockRejectedValue(new Error('deadlock'))

      const response = await POST(json({ ids: ['u1'], action: 'ban' }, ADMIN))

      expect(response.status).toBe(500)
   })
})
