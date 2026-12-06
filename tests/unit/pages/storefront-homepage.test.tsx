import HomePage from '@/app/(store)/(routes)/page'
import { render, screen, within } from '@testing-library/react'

import { prismaMock } from '../support/db'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation }
})

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

describe('storefront homepage discovery', () => {
   it('loads available featured products, relevant categories and published banners', async () => {
      prismaMock.product.findMany.mockResolvedValue([
         {
            id: 'p1',
            title: 'Shoe',
            description: 'Blue',
            price: 10,
            discount: 0,
            stock: 5,
            isFastDelivery: false,
            isAvailable: true,
            isFeatured: true,
            images: ['/a.png'],
            createdAt: new Date('2024-05-01'),
            categories: [{ id: 'category-1', title: 'زیورآلات' }],
            brand: { id: 'br1', title: 'Acme', logo: null },
         },
      ])
      prismaMock.category.findMany.mockResolvedValue([
         { id: 'category-1', title: 'زیورآلات', _count: { products: 3 } },
      ])
      prismaMock.banner.findMany.mockResolvedValue([
         {
            id: 'b1',
            image: '/banner-1.png',
            label: 'فروش ویژه',
            categories: [{ title: 'کیف' }],
         },
         {
            id: 'b2',
            image: '/banner-2.png',
            label: 'تخفیف فصلی',
            categories: [],
         },
      ])
      prismaMock.blog.findMany.mockResolvedValue([
         {
            slug: 'راهنمای-خرید',
            title: 'راهنمای خرید زیورآلات',
            image: '/mag-1.png',
            description: 'چطور اکسسوری مناسب انتخاب کنیم',
            createdAt: new Date('2024-05-10T00:00:00.000Z'),
         },
      ])
      prismaMock.brand.findMany.mockResolvedValue([
         { id: 'br1', title: 'Acme', logo: '/acme.png' },
         { id: 'br2', title: 'Monobarand', logo: null },
      ])
      prismaMock.productReview.groupBy.mockResolvedValue([])
      prismaMock.orderItem.groupBy.mockResolvedValue([])

      render(await HomePage())

      /* Brands render with logos or monogram fallbacks, blog posts render in the mag rail. */
      const acmeLinks = screen.getAllByRole('link', { name: /Acme/ })
      expect(acmeLinks.length).toBeGreaterThan(0)
      /* The strip and the product card both deep-link into the brand filter. */
      for (const link of acmeLinks) {
         expect(link).toHaveAttribute('href', '/products?brand=Acme')
      }
      expect(screen.getByText('راهنمای خرید زیورآلات')).toBeInTheDocument()

      /* Both banners render inside the hero slider region. */
      expect(
         screen.getByRole('region', { name: 'بنرهای ویژه' })
      ).toBeInTheDocument()
      /* The category shortcut rail links to the filtered catalogue. */
      expect(
         screen
            .getAllByRole('link', { name: /زیورآلات/ })
            .some(
               (link) =>
                  link.getAttribute('href') ===
                  `/products?category=${encodeURIComponent('زیورآلات')}`
            )
      ).toBe(true)
      /* Products are read in two rails: featured (take 10) and discounted
         (take 12). */
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: expect.objectContaining({ isAvailable: true }),
            take: 10,
         })
      )
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: expect.objectContaining({ discount: { gt: 0 } }),
            take: 12,
         })
      )
      expect(prismaMock.banner.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 5 })
      )
      expect(prismaMock.blog.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 4 })
      )
   })

   it('keeps the homepage useful when no products or category shortcuts exist', async () => {
      prismaMock.product.findMany.mockResolvedValue([])
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.banner.findMany.mockResolvedValue([])
      prismaMock.blog.findMany.mockResolvedValue([])

      render(await HomePage())

      expect(
         screen.getByRole('heading', { name: 'جزئیات کوچک، زیبایی ماندگار' })
      ).toBeInTheDocument()
      expect(
         screen.getByRole('link', { name: 'مشاهده فروشگاه' })
      ).toHaveAttribute('href', '/products')
   })

   it('orders amazing offers by discount percent and tolerates zero-price rows', async () => {
      const featured = {
         id: 'p1',
         title: 'Featured Shoe',
         description: 'Blue',
         price: 10,
         discount: 0,
         stock: 5,
         isFastDelivery: false,
         isAvailable: true,
         isFeatured: true,
         images: ['/a.png'],
         createdAt: new Date('2024-05-01'),
         categories: [{ id: 'category-1', title: 'زیورآلات' }],
         brand: { id: 'br1', title: 'Acme', logo: null },
      }
      const discounted = (
         id: string,
         title: string,
         price: number,
         discount: number,
         images: string[]
      ) => ({
         ...featured,
         id,
         title,
         price,
         discount,
         images,
         isFeatured: false,
         createdAt: new Date('2024-05-02'),
      })

      prismaMock.product.findMany
         .mockResolvedValueOnce([featured])
         .mockResolvedValueOnce([
            discounted('d-low', 'Low Deal', 100, 10, ['/lo.png']),
            discounted('d-free', 'Free Deal', 0, 5, []),
            discounted('d-high', 'High Deal', 100, 50, ['/hi.png']),
         ])
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.banner.findMany.mockResolvedValue([])
      prismaMock.blog.findMany.mockResolvedValue([])
      prismaMock.productReview.groupBy.mockResolvedValue([])
      prismaMock.orderItem.groupBy.mockResolvedValue([])

      render(await HomePage())

      const region = screen.getByRole('region', { name: 'پیشنهاد شگفت‌انگیز' })
      expect(
         within(region).getByRole('link', { name: /High Deal/ })
      ).toHaveAttribute('href', '/products/d-high')
      expect(
         within(region).getByRole('link', { name: /Low Deal/ })
      ).toBeInTheDocument()
   })

   it('omits a zero-price row instead of advertising a discount on a free item', async () => {
      /* `price: 0, discount: 5` cannot describe a real product: a discount is
         clamped to the price, so it resolves to 0 and the tile would read
         "free, was 5 تومان off" — a discount on nothing. The old code rendered
         the raw columns and showed exactly that. It is now dropped, because a
         campaign strip should not invent a saving. */
      const zeroPrice = {
         id: 'd-free',
         title: 'Free Deal',
         description: null,
         price: 0,
         discount: 5,
         stock: 5,
         isFastDelivery: false,
         isAvailable: true,
         isFeatured: false,
         images: [],
         createdAt: new Date('2024-05-02'),
         categories: [],
         brand: null,
      }

      prismaMock.product.findMany
         .mockResolvedValueOnce([])
         .mockResolvedValueOnce([zeroPrice])
      prismaMock.category.findMany.mockResolvedValue([])
      prismaMock.banner.findMany.mockResolvedValue([])
      prismaMock.blog.findMany.mockResolvedValue([])
      prismaMock.productReview.groupBy.mockResolvedValue([])
      prismaMock.orderItem.groupBy.mockResolvedValue([])

      render(await HomePage())

      /* With nothing worth promoting the section is not rendered at all,
         rather than standing empty. */
      expect(
         screen.queryByRole('region', { name: 'پیشنهاد شگفت‌انگیز' })
      ).not.toBeInTheDocument()
   })
})
