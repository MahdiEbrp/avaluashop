import { PATCH as productPATCH } from '@/app/api/admin/products/[productId]/route'

import { mockUserReads, ADMIN, call, json, prismaMock, silenceConsole  } from './helpers'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)
vi.mock('next/cache', () => import('../support/cache'))

/**
 * The publish gate has to ask about the product's state **after** the save.
 *
 * It used to run only when the request body contained `status`, which made the
 * word "PUBLISHED" the thing being checked rather than the product's
 * publishedness. A product that was already published could therefore be
 * stripped of its required attribute values — `PATCH { attributeValues: [] }`
 * — and remain published, because the request never mentioned status at all.
 *
 * These pin the gate against the *resulting* state so that hole cannot reopen.
 */

const PRODUCT_PUBLISHED = {
   id: 'p1',
   title: 'گوشی',
   description: null,
   price: 100_000,
   discount: 0,
   stock: 5,
   status: 'PUBLISHED',
   isAvailable: true,
   isFeatured: false,
   isFastDelivery: false,
   isPhysical: true,
   brandId: null,
}

/* `categoryId` is load-bearing: the resolver places a link by the category it
   hangs off, and a link it cannot place is silently dropped — which is how the
   gate used to answer 200 on this exact request. */
const REQUIRED_BUT_EMPTY = [
   {
      categoryId: 'cat-1',
      sortOrder: 0,
      isRequired: true,
      attribute: {
         id: 'a1',
         name: 'رنگ',
         key: 'rang',
         type: 'TEXT',
         unit: null,
         isRequired: true,
         isActive: true,
         isGlobal: false,
         isFilterable: false,
         showOnProductPage: true,
         groupId: null,
      },
   },
]

const patch = (body: unknown) =>
   productPATCH(
      json(body, ADMIN),
      call({ productId: 'p1' })
   )

beforeEach(() => {
   silenceConsole()
   vi.clearAllMocks()
   /* The permission gate reads User on every admin request; clearing
      every mock also clears the answer it needs. */
   mockUserReads(prismaMock, null)
   prismaMock.$transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)
   )
   /* The route reads the product twice: once as `existing`, and again for the
      category links the save will leave behind. One mock has to answer both. */
   prismaMock.product.findUnique.mockResolvedValue({
      ...PRODUCT_PUBLISHED,
      categories: [{ id: 'cat-1' }],
   })
   prismaMock.product.update.mockResolvedValue(PRODUCT_PUBLISHED)
   prismaMock.productVariant.count.mockResolvedValue(0)
   prismaMock.categoryAttribute.findMany.mockResolvedValue(REQUIRED_BUT_EMPTY)
   prismaMock.productAttributeValue.groupBy.mockResolvedValue([])
   prismaMock.productAttributeValue.deleteMany.mockResolvedValue({ count: 0 })
})

describe('PATCH /api/admin/products/[productId] — the gate follows the product, not the request', () => {
   it('refuses to clear required values on an already-published product', async () => {
      /* The bug: no `status` in the body, so nothing used to run. */
      const response = await patch({ attributeValues: [] })

      expect(response.status).toBe(422)
      await expect(response.json()).resolves.toEqual({
         message: 'REQUIRED_ATTRIBUTES_MISSING',
         missing: ['رنگ'],
      })
   })

   it('refuses the same clear even when the patch changes only the title', async () => {
      /* Nothing about this request looks like a publish, which is exactly the
         shape that slipped through. */
      const response = await patch({ title: 'نام تازه' })

      expect(response.status).toBe(422)
   })

   it('allows clearing required values when the product is a draft', async () => {
      prismaMock.product.findUnique.mockResolvedValue({
         ...PRODUCT_PUBLISHED,
         status: 'DRAFT',
         categories: [{ id: 'cat-1' }],
      })

      const response = await patch({ attributeValues: [] })

      /* A draft is not for sale; a half-filled product is the normal state of
         work, and blocking it would make the wizard unusable. */
      expect(response.status).not.toBe(422)
   })

   it('allows a published product to be edited when its values are present', async () => {
      prismaMock.productAttributeValue.groupBy.mockResolvedValue([
         { definitionId: 'a1' },
      ])

      const response = await patch({ title: 'نام تازه' })

      expect(response.status).toBe(200)
   })

   it('refuses to unpublish-and-hide by clearing values in the same request that stays published', async () => {
      const response = await patch({
         attributeValues: [],
         status: 'PUBLISHED',
      })

      expect(response.status).toBe(422)
   })

   it('uses the categories the save would leave, not the ones it found', async () => {
      /* A patch that moves the product to a category with a required attribute
         must be judged against the new category. */
      prismaMock.product.findUnique.mockResolvedValue({
         ...PRODUCT_PUBLISHED,
         categories: [{ id: 'old-cat' }],
      })
      prismaMock.category.findMany.mockResolvedValue([{ id: 'new-cat' }])

      await patch({ categoryIds: ['new-cat'] })

      /* T4 moved the category walk into the resolver, so the query is no
         longer narrowed by `categoryId` — it reads the link rows and the tree
         and decides in memory. What has to hold is that the *tree* was read and
         the attribute came back only for the new category: the old one is not
         in `nodes`, so a link hung off it cannot be placed. */
      expect(prismaMock.category.findMany).toHaveBeenCalled()
      expect(prismaMock.categoryAttribute.findMany).toHaveBeenCalled()

      /* A link on the old category is dropped; one on the new category stands. */
      prismaMock.categoryAttribute.findMany.mockResolvedValue([
         {
            categoryId: 'new-cat',
            sortOrder: 0,
            isRequired: true,
            attribute: {
               id: 'a1',
               name: 'رنگ',
               key: 'rang',
               type: 'TEXT',
               unit: null,
               isRequired: true,
               isActive: true,
               isGlobal: false,
               isFilterable: false,
               showOnProductPage: true,
               groupId: null,
            },
         },
      ])
      prismaMock.category.findMany.mockResolvedValue([{ id: 'new-cat', parentId: null }])

      const response = await patch({ categoryIds: ['new-cat'] })

      expect(response.status).toBe(422)
      await expect(response.json()).resolves.toEqual({
         message: 'REQUIRED_ATTRIBUTES_MISSING',
         missing: ['رنگ'],
      })
   })
})
