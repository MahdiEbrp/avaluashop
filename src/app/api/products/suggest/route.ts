import prisma from '@/lib/prisma'
import { normalizeSearchInput, searchVariants } from '@/lib/search'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Search autocomplete for the header. Returns up to 8 available products
 * whose title/brand matches the query (same variant expansion as /products),
 * plus a cheap in-title suggestion list. GET /api/products/suggest?q=…
 */
export async function GET(req: Request) {
   const { searchParams } = new URL(req.url)
   const raw = searchParams.get('q') ?? ''
   const query = normalizeSearchInput(raw).slice(0, 80).trim()

   if (query.length < 2) {
      return NextResponse.json({ products: [], suggestions: [] })
   }

   try {
      const variants = searchVariants(query)
      const or = variants.flatMap((variant) => [
         { title: { contains: variant, mode: 'insensitive' as const } },
         { brand: { title: { contains: variant, mode: 'insensitive' as const } } },
      ])

      const products = await prisma.product.findMany({
         where: { status: 'PUBLISHED', isAvailable: true, OR: or },
         select: {
            id: true,
            title: true,
            images: true,
            brand: { select: { title: true } },
         },
         orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
         take: 8,
      })

      /* Distinct keyword-ish suggestions derived from the matched titles. */
      const suggestions = [
         ...new Set(
            products.flatMap((product) =>
               product.title
                  .split(/\s+/)
                  .map((word) => word.trim())
                  .filter(
                     (word) =>
                        word.length >= 2 &&
                        word.toLocaleLowerCase('fa-IR').includes(
                           query.toLocaleLowerCase('fa-IR')
                        )
                  )
            )
         ),
      ].slice(0, 4)

      return NextResponse.json(
         {
            products: products.map((product) => ({
               id: product.id,
               title: product.title,
               image: product.images[0] ?? null,
               brand: product.brand?.title ?? null,
            })),
            suggestions,
         },
         {
            headers: {
               'cache-control': 'private, max-age=15',
            },
         }
      )
   } catch (error) {
      console.error('[SUGGEST]', error)
      return NextResponse.json({ products: [], suggestions: [] })
   }
}
