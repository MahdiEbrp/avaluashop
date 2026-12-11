import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { prismaMock } from '../support/db'

/*
 * The predicate that replaced "is there an Owner row?".
 *
 * It is a small file with a large blast radius: seven routes use it to decide
 * whether the account they just matched is an administrator, and the tables it
 * queries hold customers. The tests below are about the two ways it can be
 * wrong — saying yes to a customer, and saying yes when the database is down.
 * Both would be a privilege escalation, so both are asserted as a hard `false`.
 */

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const { adminOnly, isAdministrator, rolesOf } = await import('@/lib/admin-scope')

beforeEach(() => {
   prismaMock.userRole.count.mockReset()
   vi.spyOn(console, 'error').mockImplementation(() => {
      /* noop */
   })
})

afterEach(() => {
   vi.restoreAllMocks()
})

describe('adminOnly', () => {
   it('filters to users holding at least one role', () => {
      expect(adminOnly()).toEqual({ roles: { some: {} } })
   })

   it('returns a fresh object each call, so a caller cannot mutate the shared one', () => {
      /* `as const` stops TypeScript, not JavaScript. Returning one frozen
         module-level object would be one `Object.assign` away from a filter
         that silently matches nothing. */
      expect(adminOnly()).not.toBe(adminOnly())
   })

   it('composes with other conditions without dropping either side', () => {
      const where = {
         email: { equals: 'a@b.c', mode: 'insensitive' as const },
         ...adminOnly(),
      }
      expect(where).toEqual({
         email: { equals: 'a@b.c', mode: 'insensitive' },
         roles: { some: {} },
      })
   })
})

describe('isAdministrator', () => {
   it('is true when the user holds a role', async () => {
      prismaMock.userRole.count.mockResolvedValue(1)
      await expect(isAdministrator('u1')).resolves.toBe(true)
      expect(prismaMock.userRole.count).toHaveBeenCalledWith({
         where: { userId: 'u1' },
      })
   })

   it('is true for several roles, since the count is what is tested', async () => {
      prismaMock.userRole.count.mockResolvedValue(3)
      await expect(isAdministrator('u1')).resolves.toBe(true)
   })

   it('is false for a customer, who holds no rows at all', async () => {
      prismaMock.userRole.count.mockResolvedValue(0)
      await expect(isAdministrator('u1')).resolves.toBe(false)
   })

   /*
    * The case this function exists for. A throw must not propagate: `refresh`
    * calls it from inside a request handler, and an exception there becomes a
    * 500 — which tells the caller the session might be valid. A closed door is
    * the safe answer, and it is the same answer as "not an administrator".
    */
   it('is false, not a throw, when the database errors', async () => {
      prismaMock.userRole.count.mockRejectedValue(new Error('connection reset'))
      await expect(isAdministrator('u1')).resolves.toBe(false)
   })

   it('is false when the count comes back as null', async () => {
      prismaMock.userRole.count.mockResolvedValue(null)
      await expect(isAdministrator('u1')).resolves.toBe(false)
   })
})

describe('rolesOf', () => {
   /* A server component cannot call `requirePermission` — it has no `Request` —
      so the users page reads the viewer's roles here and narrows its own UI
      with `hasPermission`. Presentation only; every route repeats the check. */
   it('returns the role ids in the order the database gives them', async () => {
      prismaMock.userRole.findMany.mockResolvedValue([
         { roleId: 'owner' },
         { roleId: 'support' },
      ])

      await expect(rolesOf('u1')).resolves.toEqual(['owner', 'support'])
   })

   it('is empty, not a throw, when the read fails', async () => {
      /* Less UI, never more: a page that cannot read roles renders the read-only
         version of itself. */
      prismaMock.userRole.findMany.mockRejectedValue(new Error('no connection'))

      await expect(rolesOf('u1')).resolves.toEqual([])
   })

   it('is empty for a user with no roles', async () => {
      prismaMock.userRole.findMany.mockResolvedValue([])

      await expect(rolesOf('u1')).resolves.toEqual([])
   })
})
