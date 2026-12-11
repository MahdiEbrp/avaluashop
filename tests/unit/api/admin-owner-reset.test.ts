import { POST as reset } from '@/app/api/admin/auth/reset-password/route'
import { POST as sendReset } from '@/app/api/admin/owners/[ownerId]/reset-password/route'
import { PATCH } from '@/app/api/admin/owners/[ownerId]/route'
import { NextRequest } from 'next/server'

import { mockUserReads } from './helpers'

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
   /* Must precede `mockUserReads`: `clearAllMocks` wipes every implementation,
      including the one that answers the permission gate, so installing the
      default before it left the gate with nothing to return. */
   vi.clearAllMocks()
   limit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
   revoke.mockImplementation(() => Promise.resolve())
   delivery.mockResolvedValue({})
   /* Resets and reinstalls the gate's default in one step: a bare `mockReset`
      here would leave the permission check with no answer and every case in
      this file would 403 before reaching the behaviour it tests. */
   prismaMock.user.update.mockReset()
   prismaMock.user.updateMany.mockReset()
   vi.spyOn(console, 'error').mockImplementation(() => {
      /* noop */
   })
   /* `o1` is the id this file's `req()` stamps, and the route checks the
      actor against `params.ownerId`. */
   mockUserReads(prismaMock, null, 'o1')
})

describe('owner profile authorization', () => {
   it('only lets an administrator edit their own account', async () => {
      /* No admin token at all: the proxy never stamps the role header, so the
         gate refuses before the body is read. */
      expect(await statusOf(PATCH(req('/x', {}, 'user'), context))).toBe(403)

      /* A valid administrator, but `ownerId` in the URL is someone else. The
         gate answers with the caller's own id, so this has to be told to
         report `other` for the comparison to be the thing under test. */
      mockUserReads(prismaMock, null, 'other')
      expect(
         await statusOf(PATCH(req('/x', {}, 'admin', 'other'), context))
      ).toBe(403)
      expect(prismaMock.user.update).not.toHaveBeenCalled()
   })
   it('updates profile and revokes sessions and reset tokens when contact changes', async () => {
      mockUserReads(prismaMock, {
         email: 'old@example.com',
         phone: null,
      }, 'o1')
      prismaMock.user.update.mockResolvedValue({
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
      expect(prismaMock.user.update).toHaveBeenCalledWith(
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
      mockUserReads(prismaMock, {
         email: 'old@example.com',
         phone: null,
      }, 'o1')
      prismaMock.user.update.mockResolvedValue({ id: 'o1' })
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
      prismaMock.user.findFirst.mockRejectedValue(new Error('database'))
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
      mockUserReads(prismaMock, null, 'o1')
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
      mockUserReads(prismaMock, {
         email: 'old@example.com',
         phone: null,
      }, 'o1')
      prismaMock.user.update.mockRejectedValue({ code: 'P2002' })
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
      ).toBe(403)
      /* Same as the PATCH case: the gate has to report the URL's owner id for
         the "not your account" branch to be reachable at all. Reset first, so
         the earlier `o1` default does not answer this one. */
      mockUserReads(prismaMock, null, 'other')
      expect(
         await statusOf(
            sendReset(req('/x', undefined, 'admin', 'other'), context)
         )
      ).toBe(403)
      /* Back to the owner's own id, or the request is refused before the
         limiter is ever consulted. */
      mockUserReads(prismaMock, { email: 'o1@example.com' }, 'o1')
      limit.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })
      expect(await statusOf(sendReset(req('/x'), context))).toBe(429)
   })
   it('sends a token in the fragment and stores only a digest with expiry', async () => {
      mockUserReads(prismaMock, {
         email: 'owner@example.com',
      }, 'o1')
      prismaMock.user.updateMany.mockResolvedValue({ count: 1 })
      expect(await statusOf(sendReset(req('/x'), context))).toBe(200)
      const payload = delivery.mock.calls[0][0]
      expect(payload.to).toBe('owner@example.com')
      expect(payload.html).toMatch(/reset-password#[a-f0-9]{64}/)
      const data = prismaMock.user.updateMany.mock.calls[0][0].data
      expect(data.passwordResetHash).toMatch(/^[a-f0-9]{64}$/)
      expect(payload.html).not.toContain(data.passwordResetHash)
      expect(data.passwordResetExpiresAt).toBeInstanceOf(Date)
   })
   it('fails closed and deletes the pending challenge if email delivery fails', async () => {
      mockUserReads(prismaMock, {
         email: 'owner@example.com',
      }, 'o1')
      prismaMock.user.updateMany.mockResolvedValue({ count: 1 })
      delivery.mockRejectedValue(new Error('smtp'))
      expect(await statusOf(sendReset(req('/x'), context))).toBe(500)
      expect(prismaMock.user.updateMany).toHaveBeenCalledTimes(2)
      expect(prismaMock.user.updateMany.mock.calls[1][0].data).toMatchObject({
         passwordResetHash: null,
         passwordResetExpiresAt: null,
      })
   })
   it('fails safely if the lookup fails or cleanup fails', async () => {
      prismaMock.user.findFirst.mockRejectedValueOnce(new Error('lookup'))
      expect(await statusOf(sendReset(req('/x'), context))).toBe(500)
      mockUserReads(prismaMock, {
         email: 'owner@example.com',
      }, 'o1')
      prismaMock.user.updateMany
         .mockResolvedValueOnce({ count: 1 })
         .mockRejectedValueOnce(new Error('cleanup'))
      delivery.mockRejectedValue(new Error('mail'))
      expect(await statusOf(sendReset(req('/x'), context))).toBe(500)
      expect(console.error).toHaveBeenCalled()
   })
   it('rejects a changed email and missing account', async () => {
      mockUserReads(prismaMock, null, 'o1')
      expect(await statusOf(sendReset(req('/x'), context))).toBe(404)
      mockUserReads(prismaMock, {
         email: 'owner@example.com',
      }, 'o1')
      prismaMock.user.updateMany.mockResolvedValue({ count: 0 })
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
      mockUserReads(prismaMock, {
         id: 'o1',
         email: 'owner@example.com',
         passwordResetExpiresAt: new Date(Date.now() + 60_000),
      }, 'o1')
      prismaMock.user.updateMany.mockResolvedValue({ count: 1 })
      expect(await statusOf(reset(req('/x', body)))).toBe(200)
      expect(revoke).toHaveBeenCalledWith('admin', 'o1')
      const update = prismaMock.user.updateMany.mock.calls[0][0]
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
      mockUserReads(prismaMock, null, 'o1')
      expect(await statusOf(reset(req('/x', body)))).toBe(400)
      mockUserReads(prismaMock, {
         id: 'o1',
         email: 'owner@example.com',
         passwordResetExpiresAt: new Date(0),
      }, 'o1')
      expect(await statusOf(reset(req('/x', body)))).toBe(400)
      mockUserReads(prismaMock, {
         id: 'o1',
         email: 'owner@example.com',
         passwordResetExpiresAt: new Date(Date.now() + 60_000),
      }, 'o1')
      prismaMock.user.updateMany.mockResolvedValue({ count: 0 })
      expect(await statusOf(reset(req('/x', body)))).toBe(400)
   })
   it('handles malformed JSON and database failures', async () => {
      const malformed = new NextRequest('http://localhost:3000/x', {
         method: 'POST',
         headers: { 'content-type': 'application/json' },
         body: '{',
      })
      expect(await statusOf(reset(malformed))).toBe(400)
      prismaMock.user.findFirst.mockRejectedValue(new Error('database'))
      expect(await statusOf(reset(req('/x', body)))).toBe(500)
   })
   it('rate limits before verifying', async () => {
      limit.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })
      expect(await statusOf(reset(req('/x', body)))).toBe(429)
      expect(prismaMock.user.findFirst).not.toHaveBeenCalled()
   })

   it('refuses an administrator with no address', async () => {
      /* The column is nullable; mailing "" would fail later with a worse
         message and no way to tell what went wrong. */
      mockUserReads(prismaMock, { email: null }, 'o1')

      const response = await sendReset(req('/x'), context)

      expect(response.status).toBe(409)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'OWNER HAS NO EMAIL' })
      )
   })
})
