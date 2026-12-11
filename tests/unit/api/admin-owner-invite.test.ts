/**
 * `POST /api/admin/owners` — inviting an administrator.
 *
 * The acceptance criterion this route implements is a negative one: the
 * operator never sets a password for the invited person. So the assertions that
 * matter most are about what is *absent* — no `passwordHash` in the create, no
 * token in the response — plus the two gates: only a primary administrator may
 * invite, and an address that already has a role cannot be invited again.
 */
import { POST } from '@/app/api/admin/owners/route'

import { ADMIN, json, prismaMock, silenceConsole } from './helpers'

const consumeAll = vi.hoisted(() => vi.fn())
const delivery = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))
vi.mock('@/lib/mail', () => ({ sendMail: delivery }))
vi.mock('@/lib/rate-limit', async (original) => ({
   ...(await original<typeof import('@/lib/rate-limit')>()),
   consumeAll,
   clientIp: () => '127.0.0.1',
}))

const tx = {
   user: { create: vi.fn() },
   auditLog: { create: vi.fn() },
}

const invited = { id: 'o-new', name: 'مریم', email: 'maryam@example.com' }

const body = (overrides: Record<string, unknown> = {}) => ({
   name: 'مریم',
   email: 'maryam@example.com',
   roleId: 'admin',
   ...overrides,
})

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   consumeAll.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
   delivery.mockResolvedValue({})
   prismaMock.$transaction.mockImplementation(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)
   )
   tx.user.create.mockResolvedValue(invited)
   tx.auditLog.create.mockResolvedValue({ id: 'log1' })
   /* The gate also reads `user.findUnique`; answering it with `null` refuses
      every request before it reaches the route. */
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
})

describe('POST /api/admin/owners', () => {
   it('refuses a caller without `users` write', async () => {
      const response = await POST(json(body(), {}))

      expect(response.status).toBe(403)
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('refuses a non-primary administrator even with `users` write', async () => {
      /* `admin` has `users: write` — it can edit a customer — but inviting
         another administrator is how a role escalates its own reach, so the
         gate is `isPrimaryAdministrator`. */
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'isActive' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'admin' }],
            })
         return Promise.resolve(null)
      })

      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(403)
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('creates the account without a password and mails a 30-minute link', async () => {
      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(201)
      const { data } = tx.user.create.mock.calls[0][0] as {
         data: Record<string, unknown>
      }
      expect(data).not.toHaveProperty('passwordHash')
      expect(data.isCustomer).toBe(false)
      expect(data.roles).toEqual({ create: { roleId: 'admin' } })
      /* A digest, not the token; and an expiry 30 minutes out. */
      expect(data.passwordResetHash).toMatch(/^[0-9a-f]{64}$/)
      const expires = data.passwordResetExpiresAt as Date
      expect(expires.getTime()).toBeGreaterThan(Date.now() + 25 * 60_000)
      expect(delivery).toHaveBeenCalledTimes(1)
   })

   it('never returns the invitation token to the operator', async () => {
      /* The operator must not be able to open the link themselves: the account
         is not usable until the invited person reads their mail. */
      const response = await POST(json(body(), ADMIN))
      const text = JSON.stringify(await response.json())

      expect(text).not.toContain('passwordResetHash')
      expect(text).not.toContain('token')
   })

   it('records the invitation in the audit log', async () => {
      await POST(json(body(), ADMIN))

      expect(tx.auditLog.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               action: 'USER_INVITE',
               entityType: 'User',
               entityId: 'o-new',
            }),
         })
      )
   })

   it('refuses to invite an address that already has a role', async () => {
      prismaMock.user.findUnique.mockImplementation((args: unknown) => {
         const select = (args as { select?: Record<string, unknown> } | undefined)
            ?.select
         if (select && 'isActive' in select)
            return Promise.resolve({
               id: 'owner-1',
               isActive: true,
               roles: [{ roleId: 'owner' }],
            })
         /* The duplicate check, which selects `id` and `roles` only. */
         return Promise.resolve({ id: 'o1', roles: [{ roleId: 'owner' }] })
      })

      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'ALREADY_ADMIN' })
      )
   })

   it('rejects a role id the matrix does not know', async () => {
      /* A typo here would create an account that can do nothing, which looks
         like a working invitation until the person signs in. */
      const response = await POST(
         json(body({ roleId: 'superuser' }), ADMIN)
      )

      expect(response.status).toBe(400)
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('disables the invite when the mail cannot be sent, rather than leaving a live link', async () => {
      delivery.mockRejectedValue(new Error('smtp down'))

      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(502)
      expect(prismaMock.user.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: { passwordResetHash: null, passwordResetExpiresAt: null },
         })
      )
   })
})
