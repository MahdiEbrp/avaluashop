import {
   auditTrailFor,
   diffFields,
   recordAudit,
   redactSecrets,
} from '@/lib/audit'

import { prismaMock } from '../api/helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

/**
 * The audit trail has two jobs that pull in opposite directions: record enough
 * to reconstruct what happened, and never record a credential. Both are
 * enforced here rather than trusted from the call sites.
 */
describe('redactSecrets', () => {
   it('replaces credential-looking fields with a placeholder', () => {
      const result = redactSecrets({
         email: 'a@b.c',
         password: 'hunter2',
         passwordHash: '$argon2id$...',
         passwordResetHash: 'abc',
         otpHash: 'def',
         refreshToken: 'ghi',
         apiKey: 'jkl',
         secret: 'mno',
      }) as Record<string, unknown>

      expect(result.email).toBe('a@b.c')
      for (const key of [
         'password',
         'passwordHash',
         'passwordResetHash',
         'otpHash',
         'refreshToken',
         'apiKey',
         'secret',
      ]) {
         expect(result[key]).toBe('[redacted]')
      }
   })

   it('walks nested objects and arrays', () => {
      const result = redactSecrets({
         user: { email: 'a@b.c', passwordHash: 'h' },
         sessions: [{ token: 't1' }, { token: 't2' }],
      }) as {
         user: Record<string, unknown>
         sessions: Record<string, unknown>[]
      }

      expect(result.user.email).toBe('a@b.c')
      expect(result.user.passwordHash).toBe('[redacted]')
      expect(result.sessions[0].token).toBe('[redacted]')
      expect(result.sessions[1].token).toBe('[redacted]')
   })

   it('is case-insensitive, so a camelCase or snake_case variant is caught', () => {
      const result = redactSecrets({
         AccessToken: 'x',
         api_key: 'y',
         PrivateKey: 'z',
      }) as Record<string, unknown>

      expect(result.AccessToken).toBe('[redacted]')
      expect(result.api_key).toBe('[redacted]')
      expect(result.PrivateKey).toBe('[redacted]')
   })

   it('leaves dates, null and primitives untouched', () => {
      const when = new Date('2026-01-01T00:00:00Z')
      const result = redactSecrets({ when, nothing: null, count: 3 })

      expect(result).toEqual({ when, nothing: null, count: 3 })
   })

   it('does not mutate the input', () => {
      const input = { password: 'secret', keep: 'me' }

      redactSecrets(input)

      expect(input.password).toBe('secret')
   })
})

describe('diffFields', () => {
   it('reports only the fields that changed', () => {
      const diff = diffFields(
         { title: 'old', price: 100, discount: 0 },
         { title: 'new', price: 100, discount: 0 }
      )

      expect(diff).toEqual({ title: { from: 'old', to: 'new' } })
   })

   it('returns null when nothing changed', () => {
      expect(diffFields({ a: 1 }, { a: 1 })).toBeNull()
   })

   it('treats a missing value and null as the same, so an absent key is not a change', () => {
      expect(diffFields({ a: undefined }, { a: null })).toBeNull()
   })

   it('records a field that appears or disappears as null on the empty side', () => {
      expect(diffFields({}, { status: 'ARCHIVED' })).toEqual({
         status: { from: null, to: 'ARCHIVED' },
      })
      expect(diffFields({ note: 'x' }, {})).toEqual({
         note: { from: 'x', to: null },
      })
   })

   it('compares arrays by value, not by reference', () => {
      /* An equal-but-newly-built array is not a change; otherwise every save
         would report `images` as modified. */
      expect(diffFields({ images: ['a', 'b'] }, { images: ['a', 'b'] })).toBeNull()
      expect(diffFields({ images: ['a'] }, { images: ['a', 'b'] })).toEqual({
         images: { from: ['a'], to: ['a', 'b'] },
      })
   })

   it('handles a null snapshot as an empty row', () => {
      expect(diffFields(null, { a: 1 })).toEqual({ a: { from: null, to: 1 } })
      expect(diffFields({ a: 1 }, null)).toEqual({ a: { from: 1, to: null } })
   })
})

/**
 * A stand-in transaction client. `recordAudit` only touches `auditLog.create`,
 * so the fake is exactly that plus the cast that keeps the call types honest.
 */
const fakeTx = () =>
   ({ auditLog: { create: vi.fn() } }) as unknown as Parameters<
      typeof recordAudit
   >[0]

describe('recordAudit', () => {
   beforeEach(() => {
      vi.clearAllMocks()
   })

   it('writes through the given transaction client, never a top-level one', async () => {
      const client = fakeTx()

      await recordAudit(client, {
         actorId: 'admin-1',
         actorRole: 'admin',
         action: 'PRODUCT_UPDATE',
         entityType: 'Product',
         entityId: 'p1',
      })

      const create = (
         client as unknown as { auditLog: { create: ReturnType<typeof vi.fn> } }
      ).auditLog.create
      expect(create).toHaveBeenCalledTimes(1)
      /* A top-level `prisma.auditLog.create` would commit even when the
         surrounding change rolled back — the exact failure this guards. */
      expect(prismaMock.auditLog.create).not.toHaveBeenCalled()
   })

   it('redacts the diff before it is stored', async () => {
      const client = fakeTx()

      await recordAudit(client, {
         actorId: 'admin-1',
         actorRole: 'admin',
         action: 'PRODUCT_UPDATE',
         entityType: 'Product',
         entityId: 'p1',
         changes: { secretToken: { from: 'a', to: 'b' } },
      })

      const create = (
         client as unknown as { auditLog: { create: ReturnType<typeof vi.fn> } }
      ).auditLog.create
      const data = create.mock.calls[0][0].data as {
         changes: Record<string, unknown>
      }

      expect(JSON.stringify(data.changes)).not.toContain('"a"')
      expect(JSON.stringify(data.changes)).toContain('[redacted]')
   })

   it('maps absent changes and metadata to JSON null rather than dropping the keys', async () => {
      const client = fakeTx()

      await recordAudit(client, {
         actorId: 'admin-1',
         actorRole: 'admin',
         action: 'PRODUCT_CREATE',
         entityType: 'Product',
         entityId: 'p1',
      })

      const create = (
         client as unknown as { auditLog: { create: ReturnType<typeof vi.fn> } }
      ).auditLog.create
      const data = create.mock.calls[0][0].data as Record<string, unknown>

      /* `undefined` would make Prisma omit the column; an explicit null records
         that the action genuinely carried no diff. */
      expect(data).toHaveProperty('changes')
      expect(data).toHaveProperty('metadata')
   })

   it('propagates a write failure so the caller transaction rolls back', async () => {
      const client = {
         auditLog: { create: vi.fn().mockRejectedValue(new Error('db down')) },
      } as unknown as Parameters<typeof recordAudit>[0]

      /* Swallowing this would let a change commit with no trail entry. */
      await expect(
         recordAudit(client, {
            actorId: 'admin-1',
            actorRole: 'admin',
            action: 'PRODUCT_DELETE',
            entityType: 'Product',
            entityId: 'p1',
         })
      ).rejects.toThrow('db down')
   })
})

describe('auditTrailFor', () => {
   it('scopes to one entity and reads newest first', () => {
      expect(auditTrailFor('Order', 'o1')).toEqual({
         where: { entityType: 'Order', entityId: 'o1' },
         orderBy: { createdAt: 'desc' },
         take: 100,
      })
   })
})
