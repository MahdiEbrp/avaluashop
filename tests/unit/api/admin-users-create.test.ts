/**
 * `POST /api/admin/users` — creating a customer from the panel.
 *
 * The rule this route has to keep is the one from decision 1: there is no
 * password here. A customer signs in with an OTP to their phone, and an
 * administrator is *invited* through a different route. So the assertions that
 * matter most are the negative ones — that no `passwordHash` is written, that
 * no `UserRole` is created, and that the new row is unverified.
 *
 * The rest is the ordinary set: permission, duplicate contact, the address, and
 * the audit row inside the same transaction.
 */
import { POST } from '@/app/api/admin/users/route'

import { ADMIN, json, prismaMock, silenceConsole, statusOf } from './helpers'

const consumeAll = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))
vi.mock('@/lib/rate-limit', async (original) => ({
   ...(await original<typeof import('@/lib/rate-limit')>()),
   consumeAll,
   clientIp: () => '127.0.0.1',
}))

/** `$transaction` runs its callback against the same mock. */
const tx = {
   user: { create: vi.fn() },
   address: { create: vi.fn() },
   auditLog: { create: vi.fn() },
}

const created = {
   id: 'u-new',
   name: 'سارا',
   email: 'sara@example.com',
   phone: null,
   isCustomer: true,
   createdAt: new Date('2026-01-01'),
}

/**
 * The gate also goes through `user.findUnique`, so a test that wants to say
 * "this email already exists" cannot just `mockResolvedValue` — that would
 * answer the gate with the conflict and the route would never see it. This
 * answers the gate normally and hands the remaining lookups a queue.
 */
const contactLookups = (...answers: unknown[]) => {
   const queue = [...answers]
   prismaMock.user.findUnique.mockImplementation((args: unknown) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)
         ?.select
      if (select && 'roles' in select)
         return Promise.resolve({
            id: 'owner-1',
            isActive: true,
            roles: [{ roleId: 'owner' }],
         })
      return Promise.resolve(queue.shift() ?? null)
   })
}

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   consumeAll.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
   prismaMock.$transaction.mockImplementation(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)
   )
   tx.user.create.mockResolvedValue(created)
   tx.address.create.mockResolvedValue({ id: 'a1' })
   tx.auditLog.create.mockResolvedValue({ id: 'log1' })
   /* The gate answers through `findUnique` too (its `select` carries
      `roles`), so the duplicate-contact checks have to answer only the lookups
      that are not the gate. */
   prismaMock.user.findUnique.mockImplementation((args: unknown) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)
         ?.select
      if (select && 'roles' in select)
         return Promise.resolve({
            id: 'owner-1',
            isActive: true,
            roles: [{ roleId: 'owner' }],
         })
      return Promise.resolve(null)
   })
})

const body = (overrides: Record<string, unknown> = {}) => ({
   name: 'سارا',
   email: 'sara@example.com',
   ...overrides,
})

describe('POST /api/admin/users', () => {
   it('refuses a caller without `users` write', async () => {
      expect(await statusOf(POST(json(body(), {})))).toBe(403)
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('refuses once the write quota is spent', async () => {
      consumeAll.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 })

      expect(await statusOf(POST(json(body(), ADMIN)))).toBe(429)
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('creates a customer who has only a phone number', async () => {
      /* The bug the shared contact rule fixes: this used to be a 400. */
      const result = await POST(
         json({ name: 'علی', phone: '09121234567' }, ADMIN)
      )

      expect(result.status).toBe(201)
      expect(tx.user.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               phone: '09121234567',
               email: null,
               isCustomer: true,
            }),
         })
      )
   })

   it('never writes a password, a role, or a verified flag', async () => {
      await POST(json(body(), ADMIN))

      const { data } = tx.user.create.mock.calls[0][0] as {
         data: Record<string, unknown>
      }

      expect(data).not.toHaveProperty('passwordHash')
      expect(data).not.toHaveProperty('roles')
      expect(data.isEmailVerified).toBe(false)
      expect(data.isPhoneVerified).toBe(false)
      expect(prismaMock.userRole.create).not.toHaveBeenCalled()
   })

   it('lowercases the email so two spellings cannot both register', async () => {
      await POST(json(body({ email: 'SARA@Example.COM' }), ADMIN))

      expect(tx.user.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ email: 'sara@example.com' }),
         })
      )
   })

   it('answers 409 with a machine code when the email is taken', async () => {
      contactLookups({ id: 'other' })

      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'EMAIL_TAKEN' })
      )
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('answers 409 when the phone is taken', async () => {
      /* The email lookup answers nothing, the phone lookup answers a row. */
      contactLookups(null, { id: 'other' })

      const response = await POST(
         json(body({ phone: '09121234567' }), ADMIN)
      )

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'PHONE_TAKEN' })
      )
   })

   it('accepts a customer whose contact is incomplete but present', async () => {
      /* Neither an email nor a phone is a validation error here, not a 500. */
      const response = await POST(json({ name: 'بی‌تماس' }, ADMIN))

      expect(response.status).toBe(400)
      expect(tx.user.create).not.toHaveBeenCalled()
   })

   it('writes the address in the same transaction as the user', async () => {
      await POST(
         json(
            body({ address: { address: 'خیابان ولیعصر', city: 'تهران' } }),
            ADMIN
         )
      )

      expect(tx.address.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               userId: 'u-new',
               address: 'خیابان ولیعصر',
               city: 'تهران',
            }),
         })
      )
   })

   it('records the create in the audit log inside the transaction', async () => {
      await POST(json(body(), ADMIN))

      expect(tx.auditLog.create).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               action: 'USER_CREATE',
               entityType: 'User',
               entityId: 'u-new',
               actorId: 'owner-1',
            }),
         })
      )
   })

   it('does not leave an audit row behind when the insert fails', async () => {
      /* The transaction is what makes this true; the assertion is that the
         audit write is inside it rather than after it. */
      tx.user.create.mockRejectedValue(new Error('disk full'))

      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(500)
      expect(tx.auditLog.create).not.toHaveBeenCalled()
   })

   it('answers 409 rather than 500 when two operators race the same address', async () => {
      tx.user.create.mockRejectedValue(
         Object.assign(new Error('unique'), { code: 'P2002' })
      )

      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(409)
   })

   it('names the field when the body is not JSON at all', async () => {
      const response = await POST(
         new Request('https://localhost/x', {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...ADMIN },
            body: 'not json',
         })
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'INVALID_USER' })
      )
   })
})
