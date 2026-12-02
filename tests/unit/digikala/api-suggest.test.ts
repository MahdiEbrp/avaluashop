import { GET } from '@/app/api/products/suggest/route'
import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () => import('../support/db').then((m) => m.prismaModule()))

describe('products suggest API', () => {
   it('returns an empty payload for short queries without hitting the database', async () => {
      const response = await GET(
         new Request('http://localhost/api/products/suggest?q=%20%20')
      )

      expect(await response.json()).toEqual({ products: [], suggestions: [] })
      expect(prismaMock.product.findMany).not.toHaveBeenCalled()
   })

   it('returns matched products and keyword-like suggestions', async () => {
      prismaMock.product.findMany.mockResolvedValue([
         {
            id: 'p1',
            title: 'کیف چرم قهوه‌ای',
            images: ['/bag.png'],
            brand: { title: 'Acme' },
         },
         {
            id: 'p2',
            title: 'کیف دوشی مشکی',
            images: [],
            brand: null,
         },
      ])

      const response = await GET(
         new Request('http://localhost/api/products/suggest?q=' + encodeURIComponent('کیف'))
      )

      expect(response.headers.get('cache-control')).toBe('private, max-age=15')
      const body = await response.json()
      expect(body.products).toEqual([
         { id: 'p1', title: 'کیف چرم قهوه‌ای', image: '/bag.png', brand: 'Acme' },
         { id: 'p2', title: 'کیف دوشی مشکی', image: null, brand: null },
      ])
      expect(body.suggestions).toContain('کیف')
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({ take: 8 })
      )
   })

   it('returns an empty payload when the query is uppercase-only latin and nothing matches', async () => {
      prismaMock.product.findMany.mockResolvedValue([])

      const response = await GET(
         new Request('http://localhost/api/products/suggest?q=Sho')
      )

      expect(await response.json()).toEqual({ products: [], suggestions: [] })
   })

   it('logs and returns an empty payload when the database fails', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* the route logs and degrades gracefully */
      })
      prismaMock.product.findMany.mockRejectedValue(new Error('db down'))

      const response = await GET(
         new Request('http://localhost/api/products/suggest?q=shoe')
      )

      expect(await response.json()).toEqual({ products: [], suggestions: [] })
      expect(errorSpy).toHaveBeenCalled()
   })
})

describe('suggest route missing query', () => {
   it('returns an empty payload when the q parameter is absent', async () => {
      const response = await GET(new Request('http://localhost/api/products/suggest'))

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ products: [], suggestions: [] })
      expect(prismaMock.product.findMany).not.toHaveBeenCalled()
   })
})
