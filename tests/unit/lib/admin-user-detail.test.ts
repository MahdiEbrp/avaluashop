/**
 * The user detail loader, and what it must not fetch.
 *
 * The page it feeds renders a header, a form of four fields, and a table of
 * order *headers*. It used to load the user with `include`, which meant every
 * address, every payment, and every order with all of its line items and each
 * item's full product record. For a customer with a few hundred orders that is
 * megabytes of rows to render six columns.
 *
 * These tests assert the shape of the query, not its result: a `select` that
 * names what it wants, a bounded `take` on orders, and counts where the page
 * only needs a number. That is the part that silently regresses — someone adds
 * a field to the page, reaches for `include`, and the page is slow again.
 */
import { USER_DETAIL_SELECT, loadUser } from '@/lib/admin/user-detail'

import { prismaMock, resetPrismaMock } from '../support/db'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))

beforeEach(() => {
   resetPrismaMock()
   prismaMock.user.findUnique.mockResolvedValue(null)
})

describe('loadUser', () => {
   it('selects fields explicitly instead of including the whole row', async () => {
      await loadUser('u1')

      const args = prismaMock.user.findUnique.mock.calls[0]?.[0] as Record<
         string,
         unknown
      >

      expect(args.select).toBe(USER_DETAIL_SELECT)
      /* `include` returns every column, password and OTP among them. */
      expect(args).not.toHaveProperty('include')
   })

   it('never asks for credential columns', () => {
      const selected = Object.keys(USER_DETAIL_SELECT)

      for (const secret of [
         'passwordHash',
         'passwordResetHash',
         'passwordResetExpiresAt',
         'otpHash',
         'otpExpiresAt',
         'otpAttempts',
      ]) {
         expect(selected).not.toContain(secret)
      }
   })

   it('bounds the order list and orders it newest first', async () => {
      await loadUser('u1')

      expect(USER_DETAIL_SELECT.orders.take).toBe(5)
      expect(USER_DETAIL_SELECT.orders.orderBy).toEqual({ createdAt: 'desc' })
   })

   it('does not fetch order items or products', () => {
      /* The overview shows numbers, dates and statuses. Line items belong to
         the order detail page, which loads one order rather than a customer's
         whole history. */
      const ordersSelect = USER_DETAIL_SELECT.orders.select
      expect(Object.keys(ordersSelect)).not.toContain('orderItems')
      expect(Object.keys(ordersSelect)).not.toContain('product')
      expect(Object.keys(ordersSelect).toSorted((a, b) => a.localeCompare(b))).toEqual([
         'createdAt',
         'id',
         'isPaid',
         'number',
         'payable',
         'status',
      ])
   })

   it('counts addresses, payments and reviews instead of loading them', () => {
      expect(USER_DETAIL_SELECT._count.select).toEqual({
         orders: true,
         addresses: true,
         payments: true,
         productReviews: true,
      })
      expect(Object.keys(USER_DETAIL_SELECT)).not.toContain('addresses')
      expect(Object.keys(USER_DETAIL_SELECT)).not.toContain('payments')
   })

   it('carries the role rank so the access tab can compare it', () => {
      expect(USER_DETAIL_SELECT.roles.select.role.select).toEqual({
         id: true,
         labelKey: true,
         rank: true,
      })
   })
})
