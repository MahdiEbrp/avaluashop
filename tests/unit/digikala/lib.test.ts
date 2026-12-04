import {
   buildCartTotals,
   buildMiniCart,
} from '@/lib/mini-cart'
import {
   discountPercentOf,
   getPriceBreakdown,
   soldPercent,
} from '@/lib/price'
import {
   getRatingSummaries,
   summarizeRatings,
   emptyRatingSummary,
   EMPTY_DISTRIBUTION,
} from '@/lib/ratings'
import { getSoldCounts } from '@/lib/sales'
import { toProductSummary } from '@/lib/product-mapper'

import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))

describe('price helpers', () => {
   it('clamps malformed input instead of throwing', () => {
      expect(discountPercentOf(Number.NaN, 10)).toBe(0)
      expect(discountPercentOf(100, Number.POSITIVE_INFINITY)).toBe(0)
      expect(discountPercentOf(0, 10)).toBe(0)
      expect(discountPercentOf(100, 0)).toBe(0)
      expect(discountPercentOf(100, 250)).toBe(100)
   })

   it('derives integer breakdowns and clamps oversized discounts', () => {
      expect(getPriceBreakdown(100.9, 30.4)).toEqual({
         price: 100,
         discount: 30,
         finalPrice: 70,
         discountPercent: 30,
      })
      expect(getPriceBreakdown(100, 500).discount).toBe(100)
      expect(getPriceBreakdown(0, 10)).toEqual({
         price: 0,
         discount: 0,
         finalPrice: 0,
         discountPercent: 0,
      })
   })

   it('computes bounded sell-through percentages', () => {
      expect(soldPercent(0, 0)).toBe(0)
      expect(soldPercent(Number.NaN, Number.NaN)).toBe(0)
      expect(soldPercent(5, 5)).toBe(50)
      expect(soldPercent(500, 5)).toBe(99)
      expect(soldPercent(Number.POSITIVE_INFINITY, 10)).toBe(0)
   })
})

describe('rating summaries', () => {
   it('folds raw rows into a rounded distribution', () => {
      expect(
         summarizeRatings([
            { rating: 5.9, count: 2.8 },
            { rating: 3, count: 1 },
            { rating: 9, count: 10 },
            { rating: 1, count: 0 },
            { rating: 2, count: Number.NaN },
         ])
      ).toEqual({
         average: 4.3,
         count: 3,
         distribution: [0, 0, 1, 0, 2],
      })
      expect(summarizeRatings([{ rating: 0, count: 3 }])).toEqual(
         emptyRatingSummary()
      )
      expect(EMPTY_DISTRIBUTION).toEqual([0, 0, 0, 0, 0])
   })

   it('batches a map and skips products missing from the groupBy result', async () => {
      await expect(getRatingSummaries(['', ''])).resolves.toEqual(new Map())
      prismaMock.productReview.groupBy.mockResolvedValue([
         { productId: 'p1', rating: 5, _count: { _all: 2 } },
         { productId: 'p1', rating: 4, _count: { _all: 1 } },
         { productId: 'p2', rating: 1, _count: { _all: 3 } },
      ])

      const summaries = await getRatingSummaries(['p1', 'p2', 'p1'])

      expect(summaries.get('p1')).toMatchObject({ average: 4.7, count: 3 })
      expect(summaries.get('p2')).toMatchObject({ average: 1, count: 3 })
      expect(prismaMock.productReview.groupBy).toHaveBeenCalledWith(
         expect.objectContaining({ where: { productId: { in: ['p1', 'p2'] } } })
      )
   })
})

describe('sold counts', () => {
   it('returns an empty map without ids and folds grouped sums', async () => {
      await expect(getSoldCounts(['', ''])).resolves.toEqual(new Map())
      prismaMock.orderItem.groupBy.mockResolvedValue([
         { productId: 'p1', _sum: { count: 7 } },
         { productId: 'p2', _sum: { count: null } },
      ])

      const counts = await getSoldCounts(['p1', 'p2', 'p1'])

      expect(counts.get('p1')).toBe(7)
      expect(counts.get('p2')).toBe(0)
      expect(prismaMock.orderItem.groupBy).toHaveBeenCalledWith(
         expect.objectContaining({
            where: expect.objectContaining({
               productId: { in: ['p1', 'p2'] },
               order: {
                  status: {
                     notIn: [
                        'Cancelled',
                        'RefundProcessing',
                        'RefundCompleted',
                        'Denied',
                     ],
                  },
               },
            }),
         })
      )
   })
})

describe('toProductSummary', () => {
   it('keeps a missing brand as null and applies the default rating fallback', () => {
      const product = {
         id: 'p1',
         title: 'Shoe',
         description: 'Blue',
         price: 100,
         discount: 10,
         isAvailable: true,
         isFastDelivery: true,
         stock: 4,
         images: ['/a.png'],
         brand: null,
         categories: [{ id: 'c1', title: 'Shoes', description: null }],
      } as never

      expect(toProductSummary(product)).toMatchObject({
         id: 'p1',
         brand: null,
         categories: [{ id: 'c1', title: 'Shoes', description: null }],
         rating: undefined,
      })
   })

   it('maps brand and provided ratings through', () => {
      const product = {
         id: 'p1',
         title: 'Shoe',
         description: null,
         price: 100,
         discount: 0,
         isAvailable: false,
         isFastDelivery: false,
         stock: 0,
         images: [],
         brand: { id: 'b1', title: 'Acme', logo: '/logo.png' },
         categories: [{ id: 'c1', title: 'Shoes', description: 'Leather' }],
      } as never
      const rating = { average: 4, count: 2, distribution: [0, 0, 0, 1, 1] } as never

      expect(toProductSummary(product, rating)).toMatchObject({
         brand: { id: 'b1', title: 'Acme', logo: '/logo.png' },
         categories: [{ description: 'Leather' }],
         rating,
      })
   })
})

const makeMiniCartItem = (overrides: Record<string, unknown> = {}) =>
      ({
         productId: 'p1',
         count: 2,
         product: {
            id: 'p1',
            title: 'Shoe',
            price: 100,
            discount: 10,
            images: ['/a.png'],
         },
         ...overrides,
      }) as never

describe('buildMiniCart', () => {
   it('builds lines, totals and the empty checkout href', () => {
      const data = buildMiniCart(
         [
            makeMiniCartItem({ productId: 'p1' }),
            makeMiniCartItem({
               productId: 'p2',
               count: 1.9,
               product: {
                  id: 'p2',
                  title: 'Bag',
                  price: 50,
                  discount: 80,
                  images: [],
               },
            }),
         ],
         '/cart?x=1'
      )

      expect(data.itemsCount).toBe(3)
      expect(data.subtotal).toBe(180 + 0)
      expect(data.discountTotal).toBe(20 + 50)
      expect(data.checkoutHref).toBeUndefined()
      expect(data.cartHref).toBe('/cart?x=1')
      expect(data.lines[1]).toMatchObject({ quantity: 1, image: null, unitDiscount: 50 })
   })

   it('skips corrupt lines without a product or a positive count', () => {
      const data = buildMiniCart([
         makeMiniCartItem({ count: Number.NaN }),
         makeMiniCartItem({ count: -1 }),
         makeMiniCartItem({ product: undefined }),
         makeMiniCartItem({
            count: 1,
            product: { id: 'p1', title: 'Shoe', price: -5, discount: -2, images: ['/a.png'] },
         }),
      ] as never[])

      expect(data.itemsCount).toBe(1)
      expect(data.lines[0]).toMatchObject({ unitPrice: 0, unitDiscount: 0, lineTotal: 0 })
   })

   it('defaults the href argument', () => {
      expect(buildMiniCart([]).cartHref).toBe('/cart')
   })

   it('renders variant lines with their title, image and inherited pricing', () => {
      const data = buildMiniCart([
         makeMiniCartItem({
            variantId: 'v1',
            variant: {
               id: 'v1',
               title: 'مشکی / 256GB',
               price: null,
               discount: null,
               image: '/v1.png',
            },
         }),
      ])

      expect(data.lines[0]).toMatchObject({
         productId: 'p1',
         variantId: 'v1',
         title: 'Shoe — مشکی / 256GB',
         image: '/v1.png',
         unitPrice: 100,
         unitDiscount: 10,
      })
   })

   it('falls back to zero when a corrupt line has no usable price', () => {
      const data = buildMiniCart([
         makeMiniCartItem({
            product: { id: 'p1', title: 'Shoe', price: null, discount: null, images: [] },
            variant: { id: 'v1', title: null, price: null, discount: null, image: null },
         }),
      ])

      expect(data.lines[0]).toMatchObject({
         unitPrice: 0,
         unitDiscount: 0,
         lineTotal: 0,
         title: 'Shoe',
      })
   })
})

describe('buildCartTotals', () => {
   it('splits gross, discount and payable and skips corrupt lines', () => {
      const totals = buildCartTotals([
         { productId: 'p1', count: 2, product: { title: 'Shoe', price: 100, discount: 25, images: [] } },
         { productId: 'p2', count: 1, product: undefined },
         { productId: 'p3', count: 0, product: { title: 'Cap', price: 10, discount: 1, images: [] } },
      ] as never[])

      expect(totals).toEqual({
         itemsCount: 2,
         grossTotal: 200,
         discountTotal: 50,
         payableTotal: 150,
      })
   })
})

describe('buildMiniCart falsy price inputs', () => {
   it('treats zero price and zero discount as zero instead of NaN', () => {
      const data = buildMiniCart([
         {
            productId: 'p1',
            count: 2,
            product: {
               id: 'p1',
               title: 'Freebie',
               price: 0,
               discount: 0,
               images: [],
            },
         },
      ] as never[])

      expect(data.lines[0]).toMatchObject({
         unitPrice: 0,
         unitDiscount: 0,
         lineTotal: 0,
      })
      expect(data.subtotal).toBe(0)
      expect(data.discountTotal).toBe(0)
   })
})

describe('buildCartTotals falsy price inputs', () => {
   it('treats zero price and zero discount as zero instead of NaN', () => {
      const totals = buildCartTotals([
         {
            productId: 'p1',
            count: 3,
            product: { title: 'Freebie', price: 0, discount: 0, images: [] },
         },
      ] as never[])

      expect(totals).toEqual({
         itemsCount: 3,
         grossTotal: 0,
         discountTotal: 0,
         payableTotal: 0,
      })
   })
})
