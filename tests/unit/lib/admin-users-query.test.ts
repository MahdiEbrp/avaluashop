import {
   ownerSearchWhere,
   parseUsersQuery,
   userSearchWhere,
   usersPageUrl,
} from '@/lib/admin/users'

test('parses and normalizes combined users filters', () => {
   expect(parseUsersQuery({ q: ' ali ', type: 'customer', page: '2' })).toEqual(
      { q: 'ali', type: 'customer', page: 2 }
   )
   expect(parseUsersQuery({ q: ' ', type: 'invalid', page: '0' })).toEqual({
      q: undefined,
      type: undefined,
      page: 1,
   })
   expect(parseUsersQuery({ type: 'owner', page: 'broken' }).page).toBe(1)
   expect(parseUsersQuery({ q: 'a'.repeat(200) }).q).toHaveLength(100)
   expect(userSearchWhere()).toEqual({})
   expect(ownerSearchWhere('ali')).toEqual({
      OR: [
         { name: { contains: 'ali', mode: 'insensitive' } },
         { email: { contains: 'ali', mode: 'insensitive' } },
         { phone: { contains: 'ali', mode: 'insensitive' } },
      ],
   })
   expect(usersPageUrl({ q: 'ali', type: '', page: '1' }, 2)).toBe(
      '/admin/users?q=ali&page=2'
   )
})
