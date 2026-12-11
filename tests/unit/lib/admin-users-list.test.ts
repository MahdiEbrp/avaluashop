/**
 * The users list is paginated by the database, not in JavaScript.
 *
 * The previous page read *every* customer and *every* administrator with
 * `take: page * 12` each, concatenated the two arrays, sorted the whole thing
 * with `.toSorted()` and sliced a page out of it. That is correct on twelve
 * rows and wrong the moment there are more: it does two growing queries, holds
 * both halves in memory, and the `take` looks like a limit while actually
 * limiting each half — so page 3 of a mixed list could come from a table scan
 * of both segments.
 *
 * These tests pin the replacement: one `findMany` carrying `where`, `orderBy`,
 * `skip` and `take` that Prisma itself applies.
 */
import { describe, expect, it } from 'vitest'

import type { Prisma } from '@/generated/prisma/client'

import {
   USERS_PAGE_SIZE,
   buildUsersWhere,
   parseUsersQuery,
   usersListArgs,
} from '@/lib/admin/users'

describe('parseUsersQuery', () => {
   it('accepts only the three known segments', () => {
      expect(parseUsersQuery({ type: 'customer' }).type).toBe('customer')
      expect(parseUsersQuery({ type: 'admin' }).type).toBe('admin')
      expect(parseUsersQuery({ type: 'banned' }).type).toBe('banned')
   })

   it('treats an unknown segment as no filter', () => {
      /* `type=all` is the link the "all" tab will use; it must land on the same
         page as no `type` at all, not on an empty one. */
      expect(parseUsersQuery({ type: 'all' }).type).toBeUndefined()
      expect(parseUsersQuery({ type: 'owners' }).type).toBeUndefined()
      expect(parseUsersQuery({ type: '' }).type).toBeUndefined()
   })

   it('clamps a nonsense page to the first one', () => {
      for (const page of ['0', '-2', 'abc', '1.5', 'Infinity']) {
         expect(parseUsersQuery({ page }).page).toBe(1)
      }
      expect(parseUsersQuery({ page: '4' }).page).toBe(4)
   })
})

describe('buildUsersWhere', () => {
   it('is empty with no search and no segment', () => {
      expect(buildUsersWhere({})).toEqual({})
   })

   it('splits administrators from customers on roles, not on a flag', () => {
      /* Roles are the authority (D4). `isCustomer` is a label and would be
         wrong for an administrator created before the merge. */
      expect(buildUsersWhere({ type: 'admin' })).toEqual({
         AND: [{}, { roles: { some: {} } }],
      })
      expect(buildUsersWhere({ type: 'customer' })).toEqual({
         AND: [{}, { roles: { none: {} } }],
      })
   })

   it('treats banned as an orthogonal filter', () => {
      expect(buildUsersWhere({ type: 'banned' })).toEqual({
         AND: [{}, { isBanned: true }],
      })
   })

   it('combines search and segment with AND', () => {
      const where = buildUsersWhere({ q: 'سارا', type: 'admin' })
      /* `AND` is typed as a filter or an array of them; this builder always
         produces the array form, and the assertion is about that shape. */
      const and = where.AND as Prisma.UserWhereInput[]

      expect(and).toHaveLength(2)
      expect(and[1]).toEqual({ roles: { some: {} } })
      expect(JSON.stringify(and[0])).toContain('سارا')
   })
})

describe('usersListArgs', () => {
   it('asks the database for one page, in a total order', () => {
      const args = usersListArgs(parseUsersQuery({ page: '3' }))

      expect(args.skip).toBe(2 * USERS_PAGE_SIZE)
      expect(args.take).toBe(USERS_PAGE_SIZE)
      /* The tie-break on `id` is what makes offset pagination safe: two rows
         created in the same millisecond would otherwise swap places between
         requests and one of them would never be shown. */
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'asc' }])
   })

   it('selects what the table renders and nothing else', () => {
      const args = usersListArgs(parseUsersQuery({}))

      expect(args.select).toEqual({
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
      })
   })

   it('passes the same where the count uses', () => {
      /* The page runs `count({ where })` and `findMany(args)` with the same
         filter; if these two ever diverge the pagination footer lies about how
         many pages exist. */
      const query = parseUsersQuery({ q: 'علی', type: 'customer' })

      expect(usersListArgs(query).where).toEqual(buildUsersWhere(query))
   })
})
