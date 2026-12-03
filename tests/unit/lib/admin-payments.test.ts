import {
   PAYMENTS_PAGE_SIZE,
   buildPaymentWhere,
   buildPaymentsPageUrl,
   getPaymentBy,
   hasActivePaymentFilters,
   parsePaymentsQuery,
} from '@/lib/admin/payments'

describe('parsePaymentsQuery', () => {
   it('defaults to the newest sort, page 1 and no filters', () => {
      const query = parsePaymentsQuery({})

      expect(query).toEqual({
         q: undefined,
         number: undefined,
         status: undefined,
         minAmount: undefined,
         maxAmount: undefined,
         from: undefined,
         to: undefined,
         sort: 'newest',
         page: 1,
      })
   })

   it('trims and caps the name query', () => {
      expect(parsePaymentsQuery({ q: '  علی  ' }).q).toBe('علی')
      expect(parsePaymentsQuery({ q: ' '.repeat(3) }).q).toBeUndefined()
      expect(parsePaymentsQuery({ q: 'a'.repeat(150) }).q).toHaveLength(100)
   })

   it('normalizes Persian and Arabic digits in the payment number', () => {
      expect(parsePaymentsQuery({ number: '۴۲' }).number).toBe(42)
      expect(parsePaymentsQuery({ number: '٤٢' }).number).toBe(42)
   })

   it('rejects malformed payment numbers', () => {
      expect(parsePaymentsQuery({ number: '۱۲a3' }).number).toBeUndefined()
      expect(parsePaymentsQuery({ number: '-5' }).number).toBeUndefined()
      expect(parsePaymentsQuery({ number: '99999999999999999999' }).number).toBeUndefined()
   })

   it('accepts only known status values', () => {
      expect(parsePaymentsQuery({ status: 'Paid' }).status).toBe('Paid')
      expect(parsePaymentsQuery({ status: 'Processing' }).status).toBe('Processing')
      expect(parsePaymentsQuery({ status: 'Failed' }).status).toBe('Failed')
      expect(parsePaymentsQuery({ status: 'Denied' }).status).toBe('Denied')
      expect(parsePaymentsQuery({ status: 'banana' }).status).toBeUndefined()
   })

   it('parses finite decimal amounts with Persian digits', () => {
      const query = parsePaymentsQuery({ minAmount: '۱۰۰۰', maxAmount: '2500.5' })

      expect(query.minAmount).toBe(1000)
      expect(query.maxAmount).toBe(2500.5)
      expect(parsePaymentsQuery({ minAmount: 'abc' }).minAmount).toBeUndefined()
   })

   it('parses Tehran calendar-day bounds for the date range', () => {
      const query = parsePaymentsQuery({ from: '2026-11-01', to: '2026-11-30' })

      expect(query.from?.toISOString()).toBe('2026-10-31T20:30:00.000Z')
      expect(query.to?.toISOString()).toBe('2026-11-30T20:29:59.999Z')
   })

   it('rejects malformed and rollover dates', () => {
      const query = parsePaymentsQuery({ from: 'not-a-date', to: '2026-13-31' })

      expect(query.from).toBeUndefined()
      expect(query.to).toBeUndefined()
   })

   it('swaps a reversed date range instead of matching nothing', () => {
      const query = parsePaymentsQuery({ from: '2026-12-10', to: '2026-12-01' })

      expect(query.from?.getTime()).toBeLessThan(query.to?.getTime() ?? 0)
   })

   it('accepts a single side of the date range', () => {
      expect(parsePaymentsQuery({ from: '2026-11-01' }).to).toBeUndefined()
      expect(parsePaymentsQuery({ to: '2026-11-30' }).from).toBeUndefined()
   })

   it('falls back to page 1 for invalid page values', () => {
      expect(parsePaymentsQuery({ page: '-3' }).page).toBe(1)
      expect(parsePaymentsQuery({ page: 'abc' }).page).toBe(1)
      expect(parsePaymentsQuery({ page: '4' }).page).toBe(4)
   })

   it('only honours known sort values', () => {
      expect(parsePaymentsQuery({ sort: 'highest_payable' }).sort).toBe('highest_payable')
      expect(parsePaymentsQuery({ sort: 'lowest_payable' }).sort).toBe('lowest_payable')
      expect(parsePaymentsQuery({ sort: 'banana' }).sort).toBe('newest')
   })
})

describe('getPaymentBy', () => {
   it('maps each sort to a Prisma orderBy', () => {
      expect(getPaymentBy('highest_payable')).toEqual({ payable: 'desc' })
      expect(getPaymentBy('lowest_payable')).toEqual({ payable: 'asc' })
      expect(getPaymentBy('newest')).toEqual({ createdAt: 'desc' })
   })
})

describe('buildPaymentWhere', () => {
   it('builds an empty where for no filters', () => {
      expect(buildPaymentWhere(parsePaymentsQuery({}))).toEqual({})
   })

   it('builds every clause from an active filter set', () => {
      const where = buildPaymentWhere(
         parsePaymentsQuery({
            q: 'علی',
            number: '42',
            status: 'Paid',
            minAmount: '10',
            maxAmount: '100',
            from: '2026-11-01',
            to: '2026-11-30',
         })
      )

      expect(where).toMatchObject({
         number: 42,
         status: 'Paid',
         payable: { gte: 10, lte: 100 },
         user: { name: { contains: 'علی', mode: 'insensitive' } },
      })
      const createdAt = where.createdAt as { gte?: Date; lte?: Date }

      expect(createdAt.gte).toBeInstanceOf(Date)
      expect(createdAt.lte).toBeInstanceOf(Date)
   })

   it('builds single-sided date ranges', () => {
      const fromOnly = buildPaymentWhere(parsePaymentsQuery({ from: '2026-11-01' }))
      const toOnly = buildPaymentWhere(parsePaymentsQuery({ to: '2026-11-30' }))

      const fromCreatedAt = fromOnly.createdAt as { gte?: Date; lte?: Date }
      const toCreatedAt = toOnly.createdAt as { gte?: Date; lte?: Date }

      expect(fromCreatedAt).toEqual({ gte: fromCreatedAt.gte })
      expect(fromCreatedAt.lte).toBeUndefined()
      expect(toCreatedAt).toEqual({ lte: toCreatedAt.lte })
      expect(toCreatedAt.gte).toBeUndefined()
   })

   it('supports a min-only and a max-only payable filter', () => {
      expect(
         buildPaymentWhere(parsePaymentsQuery({ minAmount: '10' })).payable
      ).toEqual({ gte: 10 })
      expect(
         buildPaymentWhere(parsePaymentsQuery({ maxAmount: '10' })).payable
      ).toEqual({ lte: 10 })
   })
})

describe('hasActivePaymentFilters', () => {
   it('is false with no params and true with any filter', () => {
      expect(hasActivePaymentFilters(parsePaymentsQuery({}))).toBe(false)
      expect(hasActivePaymentFilters(parsePaymentsQuery({ q: 'x' }))).toBe(true)
      expect(hasActivePaymentFilters(parsePaymentsQuery({ number: '1' }))).toBe(true)
      expect(hasActivePaymentFilters(parsePaymentsQuery({ status: 'Paid' }))).toBe(true)
      expect(hasActivePaymentFilters(parsePaymentsQuery({ minAmount: '1' }))).toBe(true)
      expect(hasActivePaymentFilters(parsePaymentsQuery({ maxAmount: '1' }))).toBe(true)
      expect(hasActivePaymentFilters(parsePaymentsQuery({ from: '2026-11-01' }))).toBe(true)
      expect(hasActivePaymentFilters(parsePaymentsQuery({ to: '2026-11-01' }))).toBe(true)
   })
})

describe('buildPaymentsPageUrl', () => {
   it('carries the params plus the requested page', () => {
      expect(
         buildPaymentsPageUrl({ q: 'علی', status: 'Paid' }, 3)
      ).toBe('/admin/payments?q=%D8%B9%D9%84%DB%8C&status=Paid&page=3')
   })

   it('skips empty values', () => {
      expect(buildPaymentsPageUrl({ q: '', status: 'Paid' }, 2)).toBe(
         '/admin/payments?status=Paid&page=2'
      )
   })
})

describe('PAYMENTS_PAGE_SIZE', () => {
   it('matches the orders page size', () => {
      expect(PAYMENTS_PAGE_SIZE).toBe(12)
   })
})
