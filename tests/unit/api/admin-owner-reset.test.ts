import { POST as reset } from '@/app/api/admin/auth/reset-password/route'
import { POST as sendReset } from '@/app/api/admin/owners/[ownerId]/reset-password/route'
import { PATCH } from '@/app/api/admin/owners/[ownerId]/route'
import { NextRequest } from 'next/server'

import { prismaMock } from '../support/db'

const delivery = vi.hoisted(() => vi.fn())
const revoke = vi.hoisted(() => vi.fn())
const limit = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('@/lib/mail', () => ({ sendMail: delivery }))
vi.mock('@/lib/session-store', () => ({ revokeSubjectSessions: revoke }))
vi.mock('@/lib/rate-limit', async (original) => ({
   ...(await original<typeof import('@/lib/rate-limit')>()),
   consumeAll: limit,
   clientIp: () => '127.0.0.1',
}))

const context = { params: Promise.resolve({ ownerId: 'o1' }) }
function req(path: string, body?: unknown, role = 'admin', id = 'o1') {
   return new NextRequest(`http://localhost:3000${path}`, {
      method: 'POST',
      headers: {
         'content-type': 'application/json',
         'X-USER-ID': id,
         'X-USER-ROLE': role,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
   })
}
async function statusOf(result: Promise<Response>) {
   const { status } = await result
   return status
}
beforeEach(() => {
   vi.clearAllMocks()
   limit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
   revoke.mockImplementation(() => Promise.resolve())
   delivery.mockResolvedValue({})
   prismaMock.owner.findUnique.mockReset()
   prismaMock.owner.update.mockReset()
   prismaMock.owner.updateMany.mockReset()
   vi.spyOn(console, 'error').mockImplementation(() => {
      /* noop */
   })
})

describe('owner profile authorization', () => {
   it('only lets an administrator edit their own account', async () => {
      expect(await statusOf(PATCH(req('/x', {}, 'user'), context))).toBe(401)
      expect(
         await statusOf(PATCH(req('/x', {}, 'admin', 'other'), context))
      ).toBe(403)
      expect(prismaMock.owner.update).not.toHaveBeenCalled()
   })
   it('updates profile and revokes sessions and reset tokens when contact changes', async () => {
      prismaMock.owner.findUnique.mockResolvedValue({
         email: 'old@example.com',
         phone: null,
      })
      prismaMock.owner.update.mockResolvedValue({
         id: 'o1',
         name: 'نام',
         email: 'new@example.com',
         phone: null,
      })
      const response = await PATCH(
         req('/x', { name: 'نام', email: 'new@example.com', phone: null }),
         context
      )
      expect(response.status).toBe(200)
      expect(revoke).toHaveBeenCalledWith('admin', 'o1')
      expect(prismaMock.owner.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               passwordResetHash: null,
               otpHash: null,
               email: 'new@example.com',
            }),
         })
      )
   })
   it('revokes sessions for phone changes but not name-only edits', async () => {
      prismaMock.owner.findUnique.mockResolvedValue({
         email: 'old@example.com',
         phone: null,
      })
      prismaMock.owner.update.mockResolvedValue({ id: 'o1' })
      expect(
         await statusOf(
            PATCH(
               req('/x', {
                  name: 'name',
                  email: 'old@example.com',
                  phone: null,
               }),
               context
            )
         )
      ).toBe(200)
      expect(revoke).not.toHaveBeenCalled()
      expect(
         await statusOf(
            PATCH(
               req('/x', {
                  name: 'name',
                  email: 'old@example.com',
                  phone: '0912',
               }),
               context
            )
         )
      ).toBe(200)
      expect(revoke).toHaveBeenCalledTimes(2)
   })
   it('reports unexpected database errors', async () => {
      prismaMock.owner.findUnique.mockRejectedValue(new Error('database'))
      expect(
         await statusOf(
            PATCH(
               req('/x', { name: null, email: 'old@example.com', phone: null }),
               context
            )
         )
      ).toBe(500)
   })
   it('handles missing, invalid and conflicting records', async () => {
      prismaMock.owner.findUnique.mockResolvedValue(null)
      expect(
         await statusOf(
            PATCH(
               req('/x', { name: null, email: 'old@example.com', phone: null }),
               context
            )
         )
      ).toBe(404)
      expect(
         await statusOf(
            PATCH(req('/x', { name: null, email: 'bad', phone: null }), context)
         )
      ).toBe(400)
      prismaMock.owner.findUnique.mockResolvedValue({
         email: 'old@example.com',
         phone: null,
      })
      prismaMock.owner.update.mockRejectedValue({ code: 'P2002' })
      expect(
         await statusOf(
            PATCH(
               req('/x', { name: null, email: 'old@example.com', phone: null }),
               context
            )
         )
      ).toBe(409)
   })
})

describe('password reset delivery', () => {
   it('rejects other owners and enforces rate limits', async () => {
      expect(
         await statusOf(sendReset(req('/x', undefined, 'user'), context))
      ).toBe(401)
      expect(
         await statusOf(
            sendReset(req('/x', undefined, 'admin', 'other'), context)
         )
      ).toBe(403)
      limit.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })
      expect(await statusOf(sendReset(req('/x'), context))).toBe(429)
   })
   it('sends a token in the fragment and stores only a digest with expiry', async () => {
      prismaMock.owner.findUnique.mockResolvedValue({
         email: 'owner@example.com',
      })
      prismaMock.owner.updateMany.mockResolvedValue({ count: 1 })
      expect(await statusOf(sendReset(req('/x'), context))).toBe(200)
      const payload = delivery.mock.calls[0][0]
      expect(payload.to).toBe('owner@example.com')
      expect(payload.html).toMatch(/reset-password#[a-f0-9]{64}/)
      const data = prismaMock.owner.updateMany.mock.calls[0][0].data
      expect(data.passwordResetHash).toMatch(/^[a-f0-9]{64}$/)
      expect(payload.html).not.toContain(data.passwordResetHash)
      expect(data.passwordResetExpiresAt).toBeInstanceOf(Date)
   })
   it('fails closed and deletes the pending challenge if email delivery fails', async () => {
      prismaMock.owner.findUnique.mockResolvedValue({
         email: 'owner@example.com',
      })
      prismaMock.owner.updateMany.mockResolvedValue({ count: 1 })
      delivery.mockRejectedValue(new Error('smtp'))
      expect(await statusOf(sendReset(req('/x'), context))).toBe(500)
      expect(prismaMock.owner.updateMany).toHaveBeenCalledTimes(2)
      expect(prismaMock.owner.updateMany.mock.calls[1][0].data).toMatchObject({
         passwordResetHash: null,
         passwordResetExpiresAt: null,
      })
   })
   it('fails safely if the lookup fails or cleanup fails', async () => {
      prismaMock.owner.findUnique.mockRejectedValueOnce(new Error('lookup'))
      expect(await statusOf(sendReset(req('/x'), context))).toBe(500)
      prismaMock.owner.findUnique.mockResolvedValue({
         email: 'owner@example.com',
      })
      prismaMock.owner.updateMany
         .mockResolvedValueOnce({ count: 1 })
         .mockRejectedValueOnce(new Error('cleanup'))
      delivery.mockRejectedValue(new Error('mail'))
      expect(await statusOf(sendReset(req('/x'), context))).toBe(500)
      expect(console.error).toHaveBeenCalled()
   })
   it('rejects a changed email and missing account', async () => {
      prismaMock.owner.findUnique.mockResolvedValue(null)
      expect(await statusOf(sendReset(req('/x'), context))).toBe(404)
      prismaMock.owner.findUnique.mockResolvedValue({
         email: 'owner@example.com',
      })
      prismaMock.owner.updateMany.mockResolvedValue({ count: 0 })
      expect(await statusOf(sendReset(req('/x'), context))).toBe(409)
      expect(delivery).not.toHaveBeenCalled()
   })
})

describe('password reset redemption', () => {
   const token = 'a'.repeat(64)
   const body = {
      token,
      password: 'very-long-passphrase',
      confirmation: 'very-long-passphrase',
   }
   it('atomically consumes the digest and revokes old sessions', async () => {
      prismaMock.owner.findUnique.mockResolvedValue({
         id: 'o1',
         email: 'owner@example.com',
         passwordResetExpiresAt: new Date(Date.now() + 60_000),
      })
      prismaMock.owner.updateMany.mockResolvedValue({ count: 1 })
      expect(await statusOf(reset(req('/x', body)))).toBe(200)
      expect(revoke).toHaveBeenCalledWith('admin', 'o1')
      const update = prismaMock.owner.updateMany.mock.calls[0][0]
      expect(update.where.email).toBe('owner@example.com')
      expect(update.where.passwordResetHash).not.toBe(token)
      expect(update.data.passwordResetHash).toBeNull()
      expect(update.data.passwordHash).toMatch(/^\$argon2/)
   })
   it('rejects invalid, expired, reused and weak challenges', async () => {
      expect(
         await statusOf(
            reset(
               req('/x', { ...body, password: 'short', confirmation: 'short' })
            )
         )
      ).toBe(400)
      expect(
         await statusOf(reset(req('/x', { ...body, token: 'invalid' })))
      ).toBe(400)
      prismaMock.owner.findUnique.mockResolvedValue(null)
      expect(await statusOf(reset(req('/x', body)))).toBe(400)
      prismaMock.owner.findUnique.mockResolvedValue({
         id: 'o1',
         email: 'owner@example.com',
         passwordResetExpiresAt: new Date(0),
      })
      expect(await statusOf(reset(req('/x', body)))).toBe(400)
      prismaMock.owner.findUnique.mockResolvedValue({
         id: 'o1',
         email: 'owner@example.com',
         passwordResetExpiresAt: new Date(Date.now() + 60_000),
      })
      prismaMock.owner.updateMany.mockResolvedValue({ count: 0 })
      expect(await statusOf(reset(req('/x', body)))).toBe(400)
   })
   it('handles malformed JSON and database failures', async () => {
      const malformed = new NextRequest('http://localhost:3000/x', {
         method: 'POST',
         headers: { 'content-type': 'application/json' },
         body: '{',
      })
      expect(await statusOf(reset(malformed))).toBe(400)
      prismaMock.owner.findUnique.mockRejectedValue(new Error('database'))
      expect(await statusOf(reset(req('/x', body)))).toBe(500)
   })
   it('rate limits before verifying', async () => {
      limit.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })
      expect(await statusOf(reset(req('/x', body)))).toBe(429)
      expect(prismaMock.owner.findUnique).not.toHaveBeenCalled()
   })
})
