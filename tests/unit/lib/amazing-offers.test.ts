import { buildAmazingOffers } from '@/lib/amazing-offers'

/**
 * The campaign tiles used to read `Product.price` and `Product.discount`
 * directly, while every other card on the page went through
 * `resolveEffectiveSale`. On a product with variants those are different
 * numbers, so the same product advertised one price in the campaign strip and
 * another in the grid below it.
 *
 * These pin the tiles to the resolved sale view — the same one the cards use.
 */

const soldPercent = (sold: number, stock: number) =>
   sold + stock === 0 ? 0 : Math.round((sold / (sold + stock)) * 100)

const product = (id: string) => ({
   id,
   title: `محصول ${id}`,
   images: [`${id}.jpg`],
   isFastDelivery: true,
})

const noSales = new Map<string, number>()

describe('buildAmazingOffers', () => {
   it('prices a variant product from its buyable variant, not its base columns', () => {
      const offers = buildAmazingOffers(
         [
            {
               product: product('a'),
               /* The base product says 100k/0, but the cheapest BUYABLE
                  variant is 200k with 50k off. */
               sale: {
                  price: 200_000,
                  discount: 50_000,
                  stock: 4,
                  isAvailable: true,
               },
            },
         ],
         noSales,
         soldPercent
      )

      expect(offers).toHaveLength(1)
      expect(offers[0].price).toBe(200_000)
      expect(offers[0].discount).toBe(50_000)
      expect(offers[0].stock).toBe(4)
   })

   it('drops a product whose variants are all unavailable', () => {
      const offers = buildAmazingOffers(
         [
            {
               product: product('a'),
               sale: {
                  price: 100_000,
                  discount: 20_000,
                  stock: 0,
                  isAvailable: false,
               },
            },
            {
               product: product('b'),
               sale: {
                  price: 300_000,
                  discount: 30_000,
                  stock: 1,
                  isAvailable: true,
               },
            },
         ],
         noSales,
         soldPercent
      )

      /* A campaign tile is an invitation to buy. There is nothing to buy. */
      expect(offers.map((offer) => offer.id)).toEqual(['b'])
   })

   it('drops an available product with no discount', () => {
      const offers = buildAmazingOffers(
         [
            {
               product: product('a'),
               sale: {
                  price: 100_000,
                  discount: 0,
                  stock: 3,
                  isAvailable: true,
               },
            },
         ],
         noSales,
         soldPercent
      )

      expect(offers).toEqual([])
   })

   it('orders by discount percentage, not by absolute discount', () => {
      const offers = buildAmazingOffers(
         [
            {
               product: product('big'),
               /* 100k off a 1,000k item = 10%. */
               sale: {
                  price: 1_000_000,
                  discount: 100_000,
                  stock: 1,
                  isAvailable: true,
               },
            },
            {
               product: product('small'),
               /* 30k off a 100k item = 30%. The better deal. */
               sale: {
                  price: 100_000,
                  discount: 30_000,
                  stock: 1,
                  isAvailable: true,
               },
            },
         ],
         noSales,
         soldPercent
      )

      expect(offers.map((offer) => offer.id)).toEqual(['small', 'big'])
   })

   it('caps the list and carries sold counts through', () => {
      const candidates = Array.from({ length: 9 }, (_, index) => ({
         product: product(`p${index}`),
         sale: {
            price: 100_000,
            discount: 10_000 + index * 1000,
            stock: 5,
            isAvailable: true,
         },
      }))

      const offers = buildAmazingOffers(
         candidates,
         new Map([['p8', 15]]),
         soldPercent
      )

      expect(offers).toHaveLength(6)
      /* The deepest discount leads, and its sold count comes from the map. */
      expect(offers[0].id).toBe('p8')
      expect(offers[0].soldCount).toBe(15)
      expect(offers[0].soldPercent).toBe(75)
   })

   it('treats a zero-price discounted row as 0%, keeping it last', () => {
      /* `price <= 0` with a positive discount cannot occur in real data (the
         breakdown clamps the discount to the price), but the guard has to hold:
         dividing by zero would rank the row at NaN and sort it anywhere. */
      const offers = buildAmazingOffers(
         [
            {
               product: product('zero'),
               sale: { price: 0, discount: 5, stock: 1, isAvailable: true },
            },
            {
               product: product('real'),
               sale: {
                  price: 100_000,
                  discount: 20_000,
                  stock: 1,
                  isAvailable: true,
               },
            },
         ],
         noSales,
         soldPercent
      )

      expect(offers.map((offer) => offer.id)).toEqual(['real', 'zero'])
   })

   it('falls back to a null image when the product has none', () => {
      const offers = buildAmazingOffers(
         [
            {
               product: { ...product('x'), images: [] },
               sale: { price: 100_000, discount: 10_000, stock: 1, isAvailable: true },
            },
         ],
         noSales,
         soldPercent
      )

      expect(offers[0].image).toBeNull()
   })

   it('does not divide by zero on a free product', () => {
      const offers = buildAmazingOffers(
         [
            {
               product: product('free'),
               sale: { price: 0, discount: 0, stock: 1, isAvailable: true },
            },
         ],
         noSales,
         soldPercent
      )

      /* Zero discount, so it is filtered out before the percent is needed — but
         the guard is what keeps a 0/0 from becoming NaN if that changes. */
      expect(offers).toEqual([])
   })
})
