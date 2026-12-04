import type { Prisma } from '@/generated/prisma/client'

export const USERS_PAGE_SIZE = 12
export interface UsersSearchParams {
   q?: string
   type?: string
   page?: string
}
export function parseUsersQuery(params: UsersSearchParams) {
   const n = Number(params.page)
   return {
      q: params.q?.trim().slice(0, 100) || undefined,
      type:
         params.type === 'owner' || params.type === 'customer'
            ? params.type
            : undefined,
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
export const ownerSearchWhere = userSearchWhere as (
   q?: string
) => Prisma.OwnerWhereInput
export function usersPageUrl(params: UsersSearchParams, page: number) {
   const search = new URLSearchParams()
   for (const [key, value] of Object.entries({ ...params, page: String(page) }))
      if (value) search.set(key, value)
   return `/admin/users?${search}`
}
