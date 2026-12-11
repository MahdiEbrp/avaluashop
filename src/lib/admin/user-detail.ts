import type {
   AddressRow,
   PaymentRow,
   ReviewRow,
} from '@/app/admin/(dashboard)/users/[userId]/components/relation-lists'
import type { Prisma } from '@/generated/prisma/client'
/* The value, not only its type: `Pick<typeof prisma, …>` is what the page
   passes, and typing the parameter as the real client keeps the `select`s
   checked instead of cast. */
import prisma from '@/lib/prisma'

/**
 * Everything the user detail page shows, in one read.
 *
 * The previous loader used `include` on the user with no bounds: every address,
 * every payment, and *every order with all of its items and all of their
 * products*. A customer with four hundred orders dragged four hundred order
 * rows, every line item, and every product record through one query — and the
 * page does not render any of the item data. It renders a table of order
 * headers.
 *
 * So the shape is explicit:
 *
 * - Counts, not arrays, for addresses and payments. The tabs show a list, and
 *   a list is a paged read; the header only needs to know how many there are.
 * - The five most recent orders, for the overview. "Orders" as a tab is a
 *   separate paged query the same way the users list is paged.
 * - `roles` with the role row, because the access tab needs the rank to say
 *   whether this account is above or below the reader's.
 *
 * `select` rather than `include` on purpose: an `include` returns every column
 * of `User`, and that includes the password and OTP columns. They would not be
 * rendered, but they would be in the server's memory for every page view and
 * one careless `{...user}` would put them on the wire.
 */
export const USER_DETAIL_SELECT = {
   id: true,
   name: true,
   email: true,
   phone: true,
   createdAt: true,
   updatedAt: true,
   isBanned: true,
   isActive: true,
   isCustomer: true,
   isEmailVerified: true,
   isPhoneVerified: true,
   /* The subscription flags belong to "identity and contact": they are the two
      columns the profile form does not edit but an operator is asked about. */
   isEmailSubscribed: true,
   isPhoneSubscribed: true,
   birthday: true,
   referralCode: true,
   _count: {
      select: {
         orders: true,
         addresses: true,
         payments: true,
         productReviews: true,
      },
   },
   roles: {
      select: { role: { select: { id: true, labelKey: true, rank: true } } },
   },
   orders: {
      select: {
         id: true,
         number: true,
         status: true,
         isPaid: true,
         payable: true,
         createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
   },
} satisfies Prisma.UserSelect

/** The order history tab: one page of headers, no line items. */
export const USER_ORDERS_PAGE_SIZE = 20

export async function loadUser(userId: string) {
   return prisma.user.findUnique({
      where: { id: userId },
      select: USER_DETAIL_SELECT,
   })
}

export type AdminUserDetail = NonNullable<Awaited<ReturnType<typeof loadUser>>>

/**
 * The activity tab: the trail rows for one account, newest first.
 *
 * The page counts to build the tab badge and then loads the current page of
 * rows separately, so the badge is right whether or not the tab is open and the
 * page is not paying for a hundred rows on the overview.
 *
 * `AuditLog` has no foreign key to `User` on purpose (deleting an account must
 * not erase what an administrator did), so `entityId` is a plain string. The
 * trail is append-only, enforced by a trigger, which is why this needs no
 * ordering tie-breaker beyond the primary key.
 */
export const AUDIT_PAGE_SIZE = 20

/** A page number from a URL, clamped to something a query can accept. */
export function activityPageFrom(raw: string | undefined): number {
   const parsed = Number.parseInt(raw ?? '1', 10)
   return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

export function activityFor(userId: string, page = 1) {
   const take = AUDIT_PAGE_SIZE
   return {
      where: { entityType: 'User' as const, entityId: userId },
      orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
      skip: (page - 1) * take,
      take,
      select: {
         id: true,
         action: true,
         actorId: true,
         actorRole: true,
         changes: true,
         metadata: true,
         createdAt: true,
      },
   }
}

/** How many rows each read-only tab shows before it is truncated. */
export const RELATION_PAGE_SIZE = 25

/**
 * The rows for one of the three read-only tabs.
 *
 * Returned as a discriminated union rather than `unknown[]`, so the page does
 * not need a cast to hand them to the right list component — a cast there would
 * compile even if the query and the component disagreed about the shape.
 *
 * Every query is bounded. A customer with four hundred orders has payments
 * against most of them, and an unbounded `include` on a support call is the
 * page that times out on a phone.
 */
export async function loadRelation(
   client: Pick<typeof prisma, 'address' | 'payment' | 'productReview'>,
   tab: 'addresses' | 'payments' | 'reviews',
   userId: string
): Promise<
   | { kind: 'addresses'; rows: AddressRow[] }
   | { kind: 'payments'; rows: PaymentRow[] }
   | { kind: 'reviews'; rows: ReviewRow[] }
> {
   const newest = { orderBy: { createdAt: 'desc' as const }, take: RELATION_PAGE_SIZE }

   switch (tab) {
      case 'addresses': {
         const rows = await client.address.findMany({
            where: { userId },
            ...newest,
            select: {
               id: true,
               address: true,
               city: true,
               postalCode: true,
               phone: true,
               createdAt: true,
            },
         })
         return { kind: 'addresses', rows }
      }
      case 'payments': {
         const rows = await client.payment.findMany({
            where: { userId },
            ...newest,
            select: {
               id: true,
               number: true,
               payable: true,
               isSuccessful: true,
               status: true,
               refId: true,
               createdAt: true,
            },
         })
         return { kind: 'payments', rows }
      }
      case 'reviews': {
         const rows = await client.productReview.findMany({
            where: { userId },
            ...newest,
            select: {
               id: true,
               rating: true,
               text: true,
               createdAt: true,
               product: { select: { title: true } },
            },
         })
         return { kind: 'reviews', rows }
      }
   }
}

/**
 * What the row menu offers one account, given what the reader may do.
 *
 * Extracted from the list page so it can be tested as the rule it is rather than
 * by rendering a table and reading menu items. The rule has three parts that are
 * easy to get subtly wrong:
 *
 * - `view` needs only read; the page proved that by rendering.
 * - An administrator is not banned from the list — the ban action belongs to the
 *   account's own file — and only *your own* administrator row gets `edit`.
 *   Letting an `admin` edit another administrator from the list is how a
 *   demotion gets clicked by accident.
 * - `erase` is the primary-administrator call, because it destroys order
 *   history; it is hidden from everyone else, not disabled.
 */
type RowAction = 'view' | 'edit' | 'ban' | 'unban' | 'resend' | 'erase'

export function rowActionsFor(
   user: { id: string; type: 'owner' | 'customer'; status: string },
   options: {
      viewerId: string | null
      canWrite: boolean
      canErase: boolean
   }
): RowAction[] {
   const actions: RowAction[] = ['view']
   if (!options.canWrite) return actions

   if (user.type === 'owner') {
      if (user.id === options.viewerId) actions.push('edit')
      return actions
   }

   actions.push(user.status === 'banned' ? 'unban' : 'ban', 'resend')
   if (options.canErase) actions.push('erase')
   return actions
}
