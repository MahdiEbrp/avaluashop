import type { Prisma } from '@/generated/prisma/client'

export const BANNERS_PAGE_SIZE = 12
export interface BannerSearchParams {
   q?: string
   status?: string
   category?: string
   page?: string
}

export function parseBannerQuery(params: BannerSearchParams) {
   const page = Number(params.page)
   return {
      q: params.q?.trim().slice(0, 100) || undefined,
      status:
         params.status === 'active' || params.status === 'inactive'
            ? params.status
            : undefined,
      category: params.category?.trim() || undefined,
      page: Number.isSafeInteger(page) && page > 0 ? page : 1,
   }
}

export function buildBannerWhere(
   query: ReturnType<typeof parseBannerQuery>
): Prisma.BannerWhereInput {
   const where: Prisma.BannerWhereInput = {}
   if (query.q) where.label = { contains: query.q, mode: 'insensitive' }
   if (query.status) where.isActive = query.status === 'active'
   if (query.category) where.categories = { some: { id: query.category } }
   return where
}

export function bannersPageUrl(params: BannerSearchParams, page: number) {
   const search = new URLSearchParams()
   for (const [key, value] of Object.entries({
      ...params,
      page: String(page),
   })) {
      if (value) search.set(key, value)
   }
   return `/admin/banners?${search.toString()}`
}
