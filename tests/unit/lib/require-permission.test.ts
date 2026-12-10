import {
   adminActor,
   forbidden,
   requirePermission,
} from '@/lib/require-permission'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

/**
 * The gate is the last line between a valid admin token and a section that
 * administrator was not hired for. Everything here asserts a *closed* door:
 * no header, wrong header, no roles, unknown role, inactive account, and a
 * database that throws. An open door in any of those cases is the whole bug.
 */

const ADMIN_HEADERS = { 'X-USER-ROLE': 'admin', 'X-USER-ID': 'u1' }

function request(headers: Record<string, string> = ADMIN_HEADERS) {
   return new Request('https://shop.test/api/admin/products', { headers })
}

/** A `User` row with the given roles, as Prisma returns it. */
function userWith(roleIds: string[], isActive = true) {
   return {
      id: 'u1',
      isActive,
      roles: roleIds.map((roleId) => ({ roleId })),
   }
}

beforeEach(() => {
   vi.clearAllMocks()
})

describe('adminActor', () => {
   it('answers null without the admin role header', async () => {
      expect(await adminActor(new Request('https://shop.test'))).toBeNull()
      expect(prismaMock.user.findUnique).not.toHaveBeenCalled()
   })

   it('answers null when the header says customer', async () => {
      const req = request({ 'X-USER-ROLE': 'user', 'X-USER-ID': 'u1' })
      expect(await adminActor(req)).toBeNull()
   })

   it('answers null when the id header is missing', async () => {
      expect(await adminActor(request({ 'X-USER-ROLE': 'admin' }))).toBeNull()
   })

   it('reads roles from the database, not from the token', async () => {
      prismaMock.user.findUnique.mockResolvedValue(userWith(['sales']))

      expect(await adminActor(request())).toEqual({ id: 'u1', roles: ['sales'] })
   })

   it('answers null for a subject that no longer exists', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null)

      expect(await adminActor(request())).toBeNull()
   })

   it('answers null for an inactive account even with a valid token', async () => {
      /* Deactivation must take effect immediately; waiting for the token to
         expire is exactly the window an operator disables an account to close. */
      prismaMock.user.findUnique.mockResolvedValue(userWith(['owner'], false))

      expect(await adminActor(request())).toBeNull()
   })

   it('treats a database failure as a closed door', async () => {
      prismaMock.user.findUnique.mockRejectedValue(new Error('connection reset'))

      expect(await adminActor(request())).toBeNull()
   })

   it('does not select or return password material', async () => {
      prismaMock.user.findUnique.mockResolvedValue(userWith(['owner']))

      await adminActor(request())

      const { select } = prismaMock.user.findUnique.mock.calls[0][0] as {
         select: Record<string, unknown>
      }
      expect(Object.keys(select).toSorted((a, b) => a.localeCompare(b))).toEqual([
         'id',
         'isActive',
         'roles',
      ])
   })
})

describe('requirePermission', () => {
   it('answers null for an unauthenticated request', async () => {
      expect(await requirePermission(new Request('https://shop.test'), 'orders', 'read')).toBeNull()
   })

   it('answers the actor when the section is granted', async () => {
      prismaMock.user.findUnique.mockResolvedValue(userWith(['sales']))

      const actor = await requirePermission(request(), 'orders', 'write')

      expect(actor).toEqual({ id: 'u1', roles: ['sales'] })
   })

   it('answers null when the role does not cover the section', async () => {
      prismaMock.user.findUnique.mockResolvedValue(userWith(['catalog']))

      expect(await requirePermission(request(), 'orders', 'read')).toBeNull()
   })

   it('distinguishes read from write', async () => {
      prismaMock.user.findUnique.mockResolvedValue(userWith(['support']))

      expect(await requirePermission(request(), 'orders', 'read')).toEqual({
         id: 'u1',
         roles: ['support'],
      })
      expect(await requirePermission(request(), 'orders', 'write')).toBeNull()
   })

   it('answers null for a role that is not in the matrix', async () => {
      /* The guarantee that a `Role` row cannot grant access: whatever id the
         database holds, an id the code does not know is worth nothing. */
      prismaMock.user.findUnique.mockResolvedValue(userWith(['superuser']))

      expect(await requirePermission(request(), 'settings', 'read')).toBeNull()
   })

   it('answers null for an administrator with no roles at all', async () => {
      prismaMock.user.findUnique.mockResolvedValue(userWith([]))

      expect(await requirePermission(request(), 'orders', 'read')).toBeNull()
   })

   it('unions several roles', async () => {
      prismaMock.user.findUnique.mockResolvedValue(userWith(['support', 'catalog']))

      expect(await requirePermission(request(), 'orders', 'read')).not.toBeNull()
      expect(await requirePermission(request(), 'products', 'write')).not.toBeNull()
   })
})

describe('forbidden', () => {
   it('answers 403 with a machine code the UI can translate', async () => {
      const response = forbidden()

      expect(response.status).toBe(403)
      expect(await response.json()).toMatchObject({ message: expect.any(String) })
   })
})
