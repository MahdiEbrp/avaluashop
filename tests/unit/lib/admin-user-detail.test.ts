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
import {
   AUDIT_PAGE_SIZE,
   RELATION_PAGE_SIZE,
   USER_DETAIL_SELECT,
   activityFor,
   activityPageFrom,
   loadRelation,
   loadUser,
   rowActionsFor,
} from '@/lib/admin/user-detail'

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

/*
 * The three helpers the detail page's other tabs use.
 *
 * They were extracted from the page so the branching would fit in a reader's
 * head; that makes them cheap to test directly, and putting them here rather
 * than behind a render keeps this file about the *queries* — which is what
 * regresses silently.
 */

describe('activityPageFrom', () => {
   it('defaults to the first page', () => {
      /* A URL with no `page` arrives as `undefined`, which is the common case,
         not an error. An explicit variable keeps that intent readable and
         sidesteps the lint rule against a bare `undefined` argument. */
      const noPage: string | undefined = undefined

      expect(activityPageFrom(noPage)).toBe(1)
   })

   it('accepts a real page number', () => {
      expect(activityPageFrom('4')).toBe(4)
   })

   it('clamps anything a person could type in the address bar', () => {
      /* `?page=abc` and `?page=0` and `?page=-2` are not errors; they are a URL
         someone edited. Falling back to 1 is the whole point of the guard. */
      expect(activityPageFrom('abc')).toBe(1)
      expect(activityPageFrom('0')).toBe(1)
      expect(activityPageFrom('-2')).toBe(1)
   })
})

describe('activityFor', () => {
   it('pages from the first row on page one', () => {
      expect(activityFor('u1').skip).toBe(0)
   })

   it('skips whole pages', () => {
      expect(activityFor('u1', 3).skip).toBe(AUDIT_PAGE_SIZE * 2)
   })

   it('asks for one account’s trail, newest first', () => {
      const args = activityFor('u1')

      expect(args.where).toEqual({ entityType: 'User', entityId: 'u1' })
      /* `id` breaks ties: two rows written in the same millisecond would
         otherwise swap places between page loads and one would never be seen. */
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }])
   })
})

describe('loadRelation', () => {
   beforeEach(() => {
      resetPrismaMock()
      prismaMock.address.findMany.mockResolvedValue([])
      prismaMock.payment.findMany.mockResolvedValue([])
      prismaMock.productReview.findMany.mockResolvedValue([])
   })

   it('names each result so the page can narrow without a cast', async () => {
      /* `loadRelation` names the three tables it reads; the test double is the
         whole client, which is a superset. The cast says «this satisfies it». */
      const client = prismaMock as unknown as Parameters<typeof loadRelation>[0]

      await expect(loadRelation(client, 'addresses', 'u1')).resolves.toHaveProperty(
         'kind',
         'addresses'
      )
      await expect(loadRelation(client, 'payments', 'u1')).resolves.toHaveProperty(
         'kind',
         'payments'
      )
      await expect(loadRelation(client, 'reviews', 'u1')).resolves.toHaveProperty(
         'kind',
         'reviews'
      )
   })

   it('bounds every one of the three', async () => {
      /* A customer with four hundred orders has payments against most of them;
         an unbounded read here is the page that times out in a support call. */
      const client = prismaMock as unknown as Parameters<typeof loadRelation>[0]

      await loadRelation(client, 'addresses', 'u1')
      await loadRelation(client, 'payments', 'u1')
      await loadRelation(client, 'reviews', 'u1')

      for (const table of ['address', 'payment', 'productReview'] as const) {
         const [args] = prismaMock[table].findMany.mock.calls[0] as [
            { take: number; orderBy: { createdAt: string } },
         ]
         expect(args.take).toBe(RELATION_PAGE_SIZE)
         expect(args.orderBy).toEqual({ createdAt: 'desc' })
      }
   })

   it('leaves the gateway’s secrets out of the payment read', async () => {
      const client = prismaMock as unknown as Parameters<typeof loadRelation>[0]

      await loadRelation(client, 'payments', 'u1')

      const [args] = prismaMock.payment.findMany.mock.calls[0] as [
         { select: Record<string, boolean> },
      ]
      expect(Object.keys(args.select)).not.toContain('cardPan')
   })
})

describe('rowActionsFor', () => {
   const customer = { id: 'u1', type: 'customer' as const, status: 'active' }
   const admin = { id: 'o1', type: 'owner' as const, status: 'active' }

   it('offers only `view` to a reader without write', () => {
      expect(
         rowActionsFor(customer, { viewerId: 'o1', canWrite: false, canErase: true })
      ).toEqual(['view'])
   })

   it('offers ban and resend on a customer', () => {
      expect(
         rowActionsFor(customer, { viewerId: 'o1', canWrite: true, canErase: false })
      ).toEqual(['view', 'ban', 'resend'])
   })

   it('offers unban on a banned customer', () => {
      expect(
         rowActionsFor(
            { ...customer, status: 'banned' },
            { viewerId: 'o1', canWrite: true, canErase: false }
         )
      ).toEqual(['view', 'unban', 'resend'])
   })

   it('offers erase only to the primary administrator', () => {
      /* Erasing destroys order history; hiding it is the point — a disabled
         item invites a support question about why. */
      expect(
         rowActionsFor(customer, { viewerId: 'o1', canWrite: true, canErase: true })
      ).toContain('erase')
      expect(
         rowActionsFor(customer, { viewerId: 'o1', canWrite: true, canErase: false })
      ).not.toContain('erase')
   })

   it('never offers ban or erase on an administrator', () => {
      /* An administrator's access is changed from their own file, where the
         role rules and re-auth live. The list is not the place. */
      const actions = rowActionsFor(admin, {
         viewerId: 'o1',
         canWrite: true,
         canErase: true,
      })

      expect(actions).toEqual(['view', 'edit'])
   })

   it('offers edit on your own administrator row only', () => {
      const actions = rowActionsFor(admin, {
         viewerId: 'someone-else',
         canWrite: true,
         canErase: true,
      })

      expect(actions).toEqual(['view'])
   })
})
