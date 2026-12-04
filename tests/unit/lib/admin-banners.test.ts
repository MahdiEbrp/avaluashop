import {
   bannersPageUrl,
   buildBannerWhere,
   parseBannerQuery,
} from '@/lib/admin/banners'

describe('banner query', () => {
   it('normalizes filters and builds a Prisma query', () => {
      const query = parseBannerQuery({
         q: '  sale  ',
         status: 'active',
         category: ' c1 ',
         page: '2',
      })
      expect(query).toEqual({
         q: 'sale',
         status: 'active',
         category: 'c1',
         page: 2,
      })
      expect(buildBannerWhere(query)).toEqual({
         label: { contains: 'sale', mode: 'insensitive' },
         isActive: true,
         categories: { some: { id: 'c1' } },
      })
      expect(
         buildBannerWhere(parseBannerQuery({ status: 'inactive' }))
      ).toEqual({ isActive: false })
   })
   it('defaults invalid input and bounds queries', () => {
      expect(
         parseBannerQuery({
            q: '  ',
            status: 'wrong',
            page: '-1',
            category: ' ',
         })
      ).toEqual({
         q: undefined,
         status: undefined,
         category: undefined,
         page: 1,
      })
      expect(
         parseBannerQuery({ page: 'bad', q: 'a'.repeat(110) }).q
      ).toHaveLength(100)
      expect(parseBannerQuery({ page: '0' }).page).toBe(1)
      expect(buildBannerWhere(parseBannerQuery({}))).toEqual({})
   })
   it('preserves URL filters in the page URL', () => {
      expect(bannersPageUrl({ q: 'test', status: '', category: 'c1' }, 2)).toBe(
         '/admin/banners?q=test&category=c1&page=2'
      )
   })
})
