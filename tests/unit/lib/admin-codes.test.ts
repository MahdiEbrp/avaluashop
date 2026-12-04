import {
   CODES_PAGE_SIZE,
   buildCodeWhere,
   buildCodesPageUrl,
   getCodeOrderBy,
   getCodeStatus,
   hasActiveCodesFilters,
   parseCodesQuery,
} from '@/lib/admin/codes'

const NOW = new Date('2026-12-01T12:00:00.000Z')
const past = new Date('2026-11-01T00:00:00.000Z')
const future = new Date('2027-01-01T00:00:00.000Z')
const farFuture = new Date('2027-02-01T00:00:00.000Z')
const longPast = new Date('2026-10-01T00:00:00.000Z')

describe('parseCodesQuery', () => {
   it('defaults to no filters, the newest sort and page 1', () => {
      expect(parseCodesQuery({})).toEqual({
         q: undefined,
         status: undefined,
         sort: 'newest',
         page: 1,
      })
   })

   it('trims, caps and collapses blank queries', () => {
      expect(parseCodesQuery({ q: '  WINTER  ' }).q).toBe('WINTER')
      expect(parseCodesQuery({ q: ' '.repeat(3) }).q).toBeUndefined()
      expect(parseCodesQuery({ q: 'a'.repeat(150) }).q).toHaveLength(100)
   })

   it('keeps only known statuses', () => {
      expect(parseCodesQuery({ status: 'active' }).status).toBe('active')
      expect(parseCodesQuery({ status: 'upcoming' }).status).toBe('upcoming')
      expect(parseCodesQuery({ status: 'expired' }).status).toBe('expired')
      expect(parseCodesQuery({ status: 'exhausted' }).status).toBe('exhausted')
      expect(parseCodesQuery({ status: 'banana' }).status).toBeUndefined()
   })

   it('only honours known sort values', () => {
      expect(parseCodesQuery({ sort: 'newest' }).sort).toBe('newest')
      expect(parseCodesQuery({ sort: 'percent_desc' }).sort).toBe('percent_desc')
      expect(parseCodesQuery({ sort: 'percent_asc' }).sort).toBe('percent_asc')
      expect(parseCodesQuery({ sort: 'banana' }).sort).toBe('newest')
   })

   it('parses a positive page number and clamps the rest', () => {
      expect(parseCodesQuery({ page: '3' }).page).toBe(3)
      expect(parseCodesQuery({ page: '0' }).page).toBe(1)
      expect(parseCodesQuery({ page: '-2' }).page).toBe(1)
      expect(parseCodesQuery({ page: 'abc' }).page).toBe(1)
   })
})

describe('hasActiveCodesFilters', () => {
   it('is false with no params', () => {
      expect(hasActiveCodesFilters(parseCodesQuery({}))).toBe(false)
   })

   it('counts each non-default filter', () => {
      expect(hasActiveCodesFilters(parseCodesQuery({ q: 'x' }))).toBe(true)
      expect(hasActiveCodesFilters(parseCodesQuery({ status: 'active' }))).toBe(
         true
      )
      expect(
         hasActiveCodesFilters(parseCodesQuery({ sort: 'percent_desc' }))
      ).toBe(true)
   })
})

describe('getCodeStatus', () => {
   it('maps the lifecycle onto the validity window and stock', () => {
      expect(
         getCodeStatus({ startDate: future, endDate: farFuture, stock: 5 }, NOW)
      ).toBe('upcoming')
      expect(
         getCodeStatus({ startDate: longPast, endDate: past, stock: 5 }, NOW)
      ).toBe('expired')
      expect(
         getCodeStatus({ startDate: past, endDate: future, stock: 0 }, NOW)
      ).toBe('exhausted')
      expect(
         getCodeStatus({ startDate: past, endDate: future, stock: 3 }, NOW)
      ).toBe('active')
   })
})

describe('buildCodeWhere', () => {
   it('returns an empty where when nothing is filtered', () => {
      expect(buildCodeWhere(parseCodesQuery({}), NOW)).toEqual({})
   })

   it('matches code and description case-insensitively', () => {
      expect(buildCodeWhere(parseCodesQuery({ q: 'winter' }), NOW)).toEqual({
         OR: [
            { code: { contains: 'winter', mode: 'insensitive' } },
            { description: { contains: 'winter', mode: 'insensitive' } },
         ],
      })
   })

   it('maps each status onto the prisma clauses', () => {
      expect(
         buildCodeWhere(parseCodesQuery({ status: 'active' }), NOW)
      ).toEqual({
         startDate: { lte: NOW },
         endDate: { gte: NOW },
         stock: { gt: 0 },
      })
      expect(
         buildCodeWhere(parseCodesQuery({ status: 'exhausted' }), NOW)
      ).toEqual({
         startDate: { lte: NOW },
         endDate: { gte: NOW },
         stock: { lte: 0 },
      })
      expect(
         buildCodeWhere(parseCodesQuery({ status: 'upcoming' }), NOW)
      ).toEqual({ startDate: { gt: NOW } })
      expect(
         buildCodeWhere(parseCodesQuery({ status: 'expired' }), NOW)
      ).toEqual({ endDate: { lt: NOW } })
   })

   it('combines q and status', () => {
      const where = buildCodeWhere(
         parseCodesQuery({ q: 'winter', status: 'active' }),
         NOW
      )

      expect(where.OR).toBeDefined()
      expect(where.startDate).toEqual({ lte: NOW })
   })
})

describe('getCodeOrderBy', () => {
   it('orders newest first by default', () => {
      expect(getCodeOrderBy('newest')).toEqual([{ createdAt: 'desc' }])
   })

   it('orders by percent with a recency tiebreak', () => {
      expect(getCodeOrderBy('percent_desc')).toEqual([
         { percent: 'desc' },
         { createdAt: 'desc' },
      ])
      expect(getCodeOrderBy('percent_asc')).toEqual([
         { percent: 'asc' },
         { createdAt: 'desc' },
      ])
   })
})

describe('buildCodesPageUrl', () => {
   it('carries the params plus the requested page', () => {
      expect(
         buildCodesPageUrl({ q: 'WINTER', status: 'active' }, 2)
      ).toBe('/admin/codes?q=WINTER&status=active&page=2')
   })

   it('skips empty values', () => {
      expect(buildCodesPageUrl({ q: '', sort: 'percent_asc' }, 3)).toBe(
         '/admin/codes?sort=percent_asc&page=3'
      )
   })
})

describe('CODES_PAGE_SIZE', () => {
   it('matches the orders page size', () => {
      expect(CODES_PAGE_SIZE).toBe(12)
   })
})
