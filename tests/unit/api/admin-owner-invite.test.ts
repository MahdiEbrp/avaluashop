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

import { ADMIN, json, prismaMock, silenceConsole, statusOf } from './helpers'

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
   /* The gate reads `findUnique`; the duplicate check is a `findFirst` over the
      two unique contact columns. Answering both keeps every request past the
      gate without leaning on call order. */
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
   prismaMock.user.findFirst.mockResolvedValue(null)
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
      /* Explicitly null: the column is written in every create now, and a
         missing key would be indistinguishable from "not thought about". */
      expect(data.passwordHash).toBeNull()
      expect(data.recoveryCodeHashes).toEqual([])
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
         return Promise.resolve(null)
      })
      prismaMock.user.findFirst.mockResolvedValue({
         id: 'o1',
         roles: [{ roleId: 'owner' }],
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

   it('answers 400 for an unknown role', async () => {
      const response = await POST(
         json({ name: 'Ada', email: 'ada@shop.ir', roleId: 'mystery' }, ADMIN)
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'INVALID_INVITE' })
      )
   })

   it('answers 409 when the address belongs to a customer', async () => {
      /* A customer row has no roles, so `EMAIL_TAKEN` is the honest reason: the
         invite cannot quietly promote them. */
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
      prismaMock.user.findFirst.mockResolvedValue({ id: 'u1', roles: [] })

      const response = await POST(
         json({ name: 'Ada', email: 'ada@shop.ir', roleId: 'admin' }, ADMIN)
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'EMAIL_TAKEN' })
      )
   })

   it('answers 500 rather than a silent success when the write fails', async () => {
      tx.user.create.mockRejectedValue(new Error('deadlock'))

      expect(
         await statusOf(
            POST(json({ name: 'Ada', email: 'ada@shop.ir', roleId: 'admin' }, ADMIN))
         )
      ).toBe(500)
   })

   it('turns the unique-index race into a named conflict', async () => {
      /* Two operators inviting the same address: the pre-check passes for both
         and the second insert hits the unique index. `P2002` is the only honest
         answer left, and it must read as `EMAIL_TAKEN`, not a 500. */
      tx.user.create.mockRejectedValue(
         Object.assign(new Error('unique'), { code: 'P2002' })
      )

      const response = await POST(
         json({ name: 'Ada', email: 'ada@shop.ir', roleId: 'admin' }, ADMIN)
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'EMAIL_TAKEN' })
      )
   })

   it('creates a working administrator when the operator supplies a password', async () => {
      /* The shape this route exists for now: no mail server, an account that
         works the moment it is created. */
      const response = await POST(
         json(body({ password: 'a-long-enough-pass' }), ADMIN)
      )

      expect(response.status).toBe(201)
      const { data } = tx.user.create.mock.calls[0][0] as {
         data: Record<string, unknown>
      }
      expect(data.passwordHash).toMatch(/^\$argon2/)
      /* No invitation link is minted: there is nothing for the mailbox to do. */
      expect(data.passwordResetHash).toBeNull()
      expect(delivery).not.toHaveBeenCalled()

      /* Ten distinct codes, shown once, and only digests stored. */
      const payload = (await response.json()) as { recoveryCodes: string[] }
      expect(payload.recoveryCodes).toHaveLength(10)
      expect(new Set(payload.recoveryCodes).size).toBe(10)
      expect(data.recoveryCodeHashes).toHaveLength(10)
      expect(data.recoveryCodeHashes).not.toContain(payload.recoveryCodes[0])
   })

   it('accepts a phone number instead of an email', async () => {
      const response = await POST(
         json({ name: 'مریم', phone: '09121234567', roleId: 'admin', password: 'a-long-enough-pass' }, ADMIN)
      )

      expect(response.status).toBe(201)
      const { data } = tx.user.create.mock.calls[0][0] as {
         data: Record<string, unknown>
      }
      expect(data.email).toBeNull()
      expect(data.phone).toBe('09121234567')
   })

   it('refuses a contact-less administrator', async () => {
      const response = await POST(json({ name: 'مریم', roleId: 'admin' }, ADMIN))

      expect(response.status).toBe(400)
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('holds an operator-typed password to the same policy', async () => {
      const response = await POST(json(body({ password: 'short' }), ADMIN))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'PASSWORD_TOO_SHORT' })
      )
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('refuses a role at or above the caller\'s own rank', async () => {
      /* The primary gate already restricts the route; this is the second rule
         the roles screen enforces, and it must hold here too. */
      const response = await POST(json(body({ roleId: 'owner' }), ADMIN))

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'ROLE_TOO_HIGH' })
      )
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('answers 429 and names the wait when the caller is throttled', async () => {
      /* The limiter is what makes a guessed password expensive. Its refusal must
         reach the caller as a 429 with the retry hint, not as a generic 403 the
         UI would report as «wrong password». */
      consumeAll.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })

      const response = await POST(
         json({ name: 'Ada', email: 'ada@shop.ir', roleId: 'admin' }, ADMIN)
      )

      expect(response.status).toBe(429)
      expect(response.headers.get('retry-after')).toBe('30')
   })
})
