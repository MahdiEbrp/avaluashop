/* Imported after the mocks so the module picks up both doubles. */
import { CATALOG_TAG, getProductsJson } from '@/lib/catalog'

import { resetCacheMock } from '../support/cache'
import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
/* `unstable_cache` needs the Next server's incremental cache, which only
   exists inside a request. The double runs the callback and memoises it. */
vi.mock('next/cache', () => import('../support/cache'))

describe('lib/catalog', () => {
   beforeEach(() => {
      resetCacheMock()
      prismaMock.product.findMany.mockReset()
   })

   it('exposes one cache tag for admin writes to invalidate', () => {
      expect(CATALOG_TAG).toBe('catalog')
   })

   it('serialises the product payload once and returns the same string', async () => {
      prismaMock.product.findMany.mockResolvedValue([
         { id: 'p1', title: 'One', brand: null, categories: [] },
      ])

      const first = await getProductsJson()
      const second = await getProductsJson()

      expect(first).toBe(
         JSON.stringify([
            { id: 'p1', title: 'One', brand: null, categories: [] },
         ])
      )
      expect(second).toBe(first)
      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
         where: { status: 'PUBLISHED' },
         include: { brand: true, categories: true },
         orderBy: { createdAt: 'desc' },
      })
      expect(prismaMock.product.findMany).toHaveBeenCalledTimes(1)
   })
})
