import type { Prisma } from '@/generated/prisma/client'

export const USERS_PAGE_SIZE = 12
export interface UsersSearchParams {
   q?: string
   type?: string
   page?: string
}

/**
 * The segment tabs. `all` is the absence of a filter, not a value the query
 * carries — a URL with `type=all` and one with no `type` describe the same
 * page, and only one of them should exist.
 */
export const USER_SEGMENTS = ['customer', 'admin', 'banned'] as const
export type UserSegment = (typeof USER_SEGMENTS)[number]

/**
 * A segment is *not* a column. `customer` and `admin` split on `roles`, and
 * `banned` is an orthogonal flag — which is why this is a union of filters
 * rather than an enum on one field, and why the tab strip cannot be a
 * `<select>` over a database column later without revisiting this.
 */
export function isUserSegment(value: unknown): value is UserSegment {
   return typeof value === 'string' && (USER_SEGMENTS as readonly string[]).includes(value)
}

export function parseUsersQuery(params: UsersSearchParams) {
   const n = Number(params.page)
   return {
      q: params.q?.trim().slice(0, 100) || undefined,
      type: isUserSegment(params.type) ? params.type : undefined,
      page: Number.isSafeInteger(n) && n > 0 ? n : 1,
   }
}
export function userSearchWhere(q?: string): Prisma.UserWhereInput {
   return q
      ? {
           OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q, mode: 'insensitive' } },
           ],
        }
      : {}
}

/**
 * The three segments the page offers, as `where` fragments.
 *
 * `roles: { some: {} }` is the administrator predicate and `none: {}` the
 * customer one. They are complementary, which is what lets the list be one
 * query: a row is in exactly one segment, so `OR`-ing them is the same as
 * filtering by nothing.
 */
const SEGMENT_WHERE: Record<UserSegment, Prisma.UserWhereInput> = {
   customer: { roles: { none: {} } },
   admin: { roles: { some: {} } },
   banned: { isBanned: true },
}

/**
 * The `where` for the list, from the URL state.
 *
 * Search and segment combine with `AND`; the segment alone is a two-line
 * fragment, so this stays a plain function rather than a query builder. It is
 * exported because the page and its CSV export must filter identically — a
 * second copy of these four lines is how an export starts disagreeing with
 * what the operator sees.
 */
export function buildUsersWhere(query: {
   q?: string
   type?: UserSegment
}): Prisma.UserWhereInput {
   const search = userSearchWhere(query.q)
   if (!query.type) return search
   return { AND: [search, SEGMENT_WHERE[query.type]] }
}

/**
 * Row shape the list renders. `_count` is flattened by the caller.
 *
 * `isEmailVerified` / `isPhoneVerified` are here for the status column, which
 * distinguishes "banned" from "never confirmed" — the second is not an error
 * but it does mean the account cannot sign in, and a column that showed both
 * as active would hide a support problem behind a green chip.
 */
export const USERS_LIST_SELECT = {
   id: true,
   name: true,
   email: true,
   phone: true,
   createdAt: true,
   isBanned: true,
   isEmailVerified: true,
   isPhoneVerified: true,
   isCustomer: true,
   _count: { select: { orders: true } },
   roles: { select: { role: { select: { id: true, rank: true } } } },
} satisfies Prisma.UserSelect

/**
 * Order for the list. `createdAt desc, id asc` is total (ids are unique), so
 * offset pagination cannot repeat or skip a row between two identical
 * timestamps — the failure mode that made the old in-memory sort look correct
 * on a small table and drift on a large one.
 */
export const USERS_ORDER_BY: Prisma.UserOrderByWithRelationInput[] = [
   { createdAt: 'desc' },
   { id: 'asc' },
]

/** Exactly the arguments the page passes to Prisma, so a test can assert them. */
export function usersListArgs(query: ReturnType<typeof parseUsersQuery>) {
   return {
      where: buildUsersWhere(query),
      orderBy: USERS_ORDER_BY,
      skip: (query.page - 1) * USERS_PAGE_SIZE,
      take: USERS_PAGE_SIZE,
      select: USERS_LIST_SELECT,
   }
}
/**
 * No `ownerSearchWhere` any more: administrators are `User` rows, so the same
 * text filter applies to both segments and a second helper would only be a
 * copy that could drift from this one. The segment split is `roles: { some }`
 * versus `roles: { none }` at the call site.
 */
export function usersPageUrl(params: UsersSearchParams, page: number) {
   const search = new URLSearchParams()
   for (const [key, value] of Object.entries({ ...params, page: String(page) }))
      if (value) search.set(key, value)
   return `/admin/users?${search}`
}
