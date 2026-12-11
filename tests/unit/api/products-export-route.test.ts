import { GET } from '@/app/api/admin/products/export/route'
import { prismaMock } from '../support/db'

vi.mock('@/lib/prisma', () =>
   import('../support/db').then((m) => m.prismaModule())
)

const row = {
   id: 'p1',
   title: 'کفش, «دو»',
   price: 500_000,
   discount: 50_000,
   stock: 3,
   isAvailable: true,
   categories: [{ title: 'کفش' }],
   brand: { title: 'آدیداس' },
   _count: { orders: 7 },
}

/**
 * The proxy stamps these two headers after verifying the JWT; `adminId` reads
 * them and nothing else, so this is the whole authentication surface of the
 * route.
 */
const request = (query = '', withAuth = true) => {
   const headers: Record<string, string> = withAuth
      ? { 'X-USER-ROLE': 'admin', 'X-USER-ID': 'owner-1' }
      : {}
   return new Request(`http://localhost/api/admin/products/export?${query}`, {
      headers,
   })
}

const bodyOf = async (response: Response) => response.text()

beforeEach(() => {
   prismaMock.product.findMany.mockResolvedValue([row])
   prismaMock.product.count.mockResolvedValue(1)
})

describe('products CSV export', () => {
   it('refuses an anonymous request', async () => {
      const response = await GET(request('', false))

      expect(response.status).toBe(403)
      expect(prismaMock.product.findMany).not.toHaveBeenCalled()
   })

   it('exports the whole filtered set, not the page', async () => {
      await GET(request('category=c1&page=3&per=25'))

      /* The filters reach Prisma; paging does not, because the file is the
         list rather than a page of it. */
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.objectContaining({
            where: { categories: { some: { id: 'c1' } } },
            take: 5000,
         })
      )
      expect(prismaMock.product.findMany).toHaveBeenCalledWith(
         expect.not.objectContaining({ skip: expect.anything() as unknown })
      )
   })

   it('counts with the same filter the table used', async () => {
      const response = await GET(request('stock=out'))

      expect(prismaMock.product.count).toHaveBeenCalledWith({
         where: { stock: { equals: 0 } },
      })
      expect(response.headers.get('X-Total-Count')).toBe('1')
   })

   it('writes a BOM so Excel reads Persian correctly', async () => {
      const response = await GET(request())
      const bytes = new Uint8Array(await response.arrayBuffer())

      /* EF BB BF — a string-level check would miss it, because TextDecoder
         strips the mark on the way back to UTF-8. */
      expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xEF, 0xBB, 0xBF])
   })

   it('quotes a field containing a comma', async () => {
      const body = await bodyOf(await GET(request()))

      expect(body).toContain('"کفش, «دو»"')
   })

   it('doubles the quotes inside a quoted field', async () => {
      prismaMock.product.findMany.mockResolvedValue([
         { ...row, title: 'say "hi"' },
      ])

      const body = await bodyOf(await GET(request()))

      expect(body).toContain('"say ""hi"""')
   })

   it('computes the final price and falls back for a missing brand', async () => {
      prismaMock.product.findMany.mockResolvedValue([
         { ...row, brand: null, categories: [] },
      ])

      const body = await bodyOf(await GET(request()))
      const [header, data] = body.split('\r\n')

      expect(header).toContain('finalPrice')
      /* price 500000 - discount 50000 */
      expect(data).toContain('450000')
      /* brand and category are empty strings, not the word "null". */
      expect(data).not.toContain('null')
   })

   it('serves the file as a CSV attachment', async () => {
      const response = await GET(request())

      expect(response.headers.get('Content-Type')).toBe(
         'text/csv; charset=utf-8'
      )
      expect(response.headers.get('Content-Disposition')).toContain(
         'attachment'
      )
      expect(response.headers.get('Cache-Control')).toBe('no-store')
   })

   it('reports a database failure as a 500', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })
      prismaMock.product.findMany.mockRejectedValue(new Error('boom'))

      const response = await GET(request())

      expect(response.status).toBe(500)
      expect(errorSpy).toHaveBeenCalled()
      errorSpy.mockRestore()
   })
})
