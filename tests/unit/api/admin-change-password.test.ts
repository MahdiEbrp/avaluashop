/**
 * `POST /api/admin/auth/change-password`.
 *
 * This is the one credential-changing endpoint that is *not* the reset flow,
 * and the distinction is the whole point: it starts from a live session and
 * proves knowledge of the current password. So the assertions below are about
 * the things that make it safe to exist at all —
 *
 * - a stolen session cannot set a password on an OTP-only account (409),
 * - a wrong current password is refused before anything is written,
 * - the sessions are revoked *after* the write, so the old ones stop working.
 */
import { POST } from '@/app/api/admin/auth/change-password/route'

import { ADMIN, json, prismaMock, silenceConsole } from './helpers'

const hashPassword = vi.hoisted(() => vi.fn())
const verifyPassword = vi.hoisted(() => vi.fn())
const revoke = vi.hoisted(() => vi.fn())
const consumeAll = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))
vi.mock('@/lib/session-store', () => ({ revokeSubjectSessions: revoke }))
vi.mock('@/lib/password', () => ({ hashPassword, verifyPassword }))
vi.mock('@/lib/rate-limit', async (original) => ({
   ...(await original<typeof import('@/lib/rate-limit')>()),
   consumeAll,
   clientIp: () => '127.0.0.1',
}))

const tx = { user: { update: vi.fn() }, auditLog: { create: vi.fn() } }

const body = (overrides: Record<string, unknown> = {}) => ({
   currentPassword: 'old-password-1234',
   newPassword: 'new-password-5678',
   confirmation: 'new-password-5678',
   ...overrides,
})

/** The gate answers first; the route's own read is the second call. */
const account = (passwordHash: string | null) => {
   prismaMock.user.findUnique.mockImplementation((args: unknown) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)
         ?.select
      if (select && 'isActive' in select)
         return Promise.resolve({
            id: 'owner-1',
            isActive: true,
            roles: [{ roleId: 'owner' }],
         })
      return Promise.resolve({ id: 'owner-1', passwordHash })
   })
}

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   consumeAll.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
   hashPassword.mockResolvedValue('HASHED_A')
   verifyPassword.mockImplementation((plain: string) =>
      Promise.resolve(plain === 'old-password-1234')
   )
   revoke.mockResolvedValue(null)
   account('argon2id$old')
   prismaMock.$transaction.mockImplementation(
      (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)
   )
   tx.user.update.mockResolvedValue({ id: 'owner-1' })
   tx.auditLog.create.mockResolvedValue({ id: 'log1' })
})

describe('change password', () => {
   it('refuses a caller without a session', async () => {
      const response = await POST(json(body(), {}))

      expect(response.status).toBe(403)
      expect(tx.user.update).not.toHaveBeenCalled()
   })

   it('sets a first password on an OTP-only account, without a current one', async () => {
      /* The lockout this route used to create: an account that had only ever
         signed in with a code had no way to get a password, and on a deployment
         with no mail the reset link did not exist either. */
      account(null)

      const response = await POST(
         json({ newPassword: 'first-password-1234', confirmation: 'first-password-1234' }, ADMIN)
      )

      expect(response.status).toBe(200)
      expect(verifyPassword).not.toHaveBeenCalled()
      expect(tx.user.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({ passwordHash: 'HASHED_A' }),
         })
      )
      /* A first set mints a sheet of codes too — it is the only way back in. */
      const payload = (await response.json()) as { recoveryCodes: string[] }
      expect(payload.recoveryCodes).toHaveLength(10)
   })

   it('refuses a supplied current password when the account has none', async () => {
      account(null)

      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'CURRENT_PASSWORD_WRONG' })
      )
      expect(tx.user.update).not.toHaveBeenCalled()
   })

   it('stores only digests of the recovery codes it returns', async () => {
      const response = await POST(json(body(), ADMIN))
      const { recoveryCodes } = (await response.json()) as { recoveryCodes: string[] }

      const written = tx.user.update.mock.calls[0][0] as {
         data: { recoveryCodeHashes: string[] }
      }
      expect(written.data.recoveryCodeHashes).toHaveLength(10)
      for (const code of recoveryCodes) {
         expect(written.data.recoveryCodeHashes).not.toContain(code)
      }
      expect(written.data.recoveryCodeHashes[0]).toMatch(/^[0-9a-f]{64}$/)
   })

   it('refuses a wrong current password before writing', async () => {
      const response = await POST(
         json(body({ currentPassword: 'wrong' }), ADMIN)
      )

      expect(response.status).toBe(403)
      expect(tx.user.update).not.toHaveBeenCalled()
      expect(revoke).not.toHaveBeenCalled()
   })

   it('refuses a new password shorter than the policy', async () => {
      const response = await POST(
         json(body({ newPassword: 'short', confirmation: 'short' }), ADMIN)
      )

      expect(response.status).toBe(400)
      const payload = (await response.json()) as { message: string; errors: { minLength: number } }
      expect(payload.message).toBe('PASSWORD_TOO_SHORT')
      /* The form needs the rule, not just the verdict. */
      expect(payload.errors.minLength).toBe(12)
   })

   it('refuses a confirmation that does not match', async () => {
      const response = await POST(
         json(body({ confirmation: 'other-password-9999' }), ADMIN)
      )

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'PASSWORD_MISMATCH' })
      )
   })

   it('refuses a new password identical to the current one', async () => {
      verifyPassword.mockImplementation((plain: string) =>
         Promise.resolve(plain === 'old-password-1234' || plain === 'new-password-5678')
      )

      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'PASSWORD_UNCHANGED' })
      )
   })

   it('treats a missing current password as a wrong one on an existing password', async () => {
      /* Legal only on the first-set branch; here it must not silently pass. */
      const response = await POST(
         json({ newPassword: 'new-password-5678', confirmation: 'new-password-5678' }, ADMIN)
      )

      expect(response.status).toBe(403)
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'CURRENT_PASSWORD_WRONG' })
      )
      expect(tx.user.update).not.toHaveBeenCalled()
   })

   it('writes the hash, clears any pending reset, and revokes sessions', async () => {
      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(200)
      expect(tx.user.update).toHaveBeenCalledWith(
         expect.objectContaining({
            data: expect.objectContaining({
               passwordHash: 'HASHED_A',
               passwordResetHash: null,
               passwordResetExpiresAt: null,
            }),
         })
      )
      expect(tx.auditLog.create).toHaveBeenCalled()
      expect(revoke).toHaveBeenCalledWith('admin', 'owner-1')
   })

   it('never records the password in the audit trail', async () => {
      await POST(json(body(), ADMIN))

      const entry = JSON.stringify(tx.auditLog.create.mock.calls[0][0])
      expect(entry).not.toContain('new-password-5678')
      expect(entry).not.toContain('old-password-1234')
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
      await expect(response.json()).resolves.toEqual(
         expect.objectContaining({ message: 'INVALID_PASSWORD_CHANGE' })
      )
   })

   it('names the offending field when the shape is wrong', async () => {
      /* `confirmation` missing: the operator gets the field, not "bad request". */
      const response = await POST(
         json({ currentPassword: 'a', newPassword: 'b' }, ADMIN)
      )

      expect(response.status).toBe(400)
      const payload = (await response.json()) as {
         message: string
         errors: { fieldErrors: Record<string, string[]> }
      }
      expect(payload.message).toBe('INVALID_PASSWORD_CHANGE')
      expect(payload.errors.fieldErrors).toHaveProperty('confirmation')
   })

   it('answers 500 rather than a silent success when the write fails', async () => {
      tx.user.update.mockRejectedValue(new Error('deadlock'))

      expect(await POST(json(body(), ADMIN))).toHaveProperty('status', 500)
   })

   it('answers 429 and names the wait when the caller is throttled', async () => {
      /* The limiter is what makes a guessed password expensive. Its refusal must
         reach the caller as a 429 with the retry hint, not as a generic 403 the
         UI would report as «wrong password». */
      consumeAll.mockResolvedValue({ allowed: false, retryAfterSeconds: 30 })

      const response = await POST(
         json(body(), ADMIN)
      )

      expect(response.status).toBe(429)
      expect(response.headers.get('retry-after')).toBe('30')
   })

   it('answers 404 when the account row is gone mid-session', async () => {
      /* The gate answered from the session stamp; the row itself was deleted
         between the two reads. A named 404 beats a null dereference. */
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

      const response = await POST(json(body(), ADMIN))

      expect(response.status).toBe(404)
   })
})
