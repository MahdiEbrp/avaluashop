import {
   buildProductOrderBy,
   buildProductWhere,
   type ProductSearchParams,
} from '@/lib/admin/product-filters'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { NextResponse } from 'next/server'

/** Column order in the file. Stable because spreadsheets depend on it. */
const HEADERS = [
   'id',
   'title',
   'price',
   'discount',
   'finalPrice',
   'stock',
   'sales',
   'isAvailable',
   'category',
   'brand',
] as const

/**
 * Guard against a filter that matches the whole catalogue. A 40k-row file is
 * not a spreadsheet, it is a timeout.
 */
const MAX_EXPORT_ROWS = 5000

/* Call sites coalesce the optional fields to `''` before they get here, so
   this only ever quotes and escapes. */
function csvCell(value: string | number | boolean): string {
   const text = String(value)
   return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/**
 * The products CSV for the *current filter*, not the current page.
 *
 * The button used to serialise the rows the client already had, so a filtered
 * list of 124 products across five pages exported 25. The count in the label
 * and the number of rows in the file are now the same query, which is why the
 * `where` builder lives in `lib/admin/product-filters` and is imported here
 * rather than re-implemented.
 */
export async function GET(req: Request) {
   if (!adminId(req)) {
      return NextResponse.json({ message: 'UNAUTHORIZED' }, { status: 401 })
   }

   const url = new URL(req.url)
   const params: ProductSearchParams = Object.fromEntries(
      url.searchParams.entries()
   )

   const where = buildProductWhere(params)

   try {
      const [total, products] = await Promise.all([
         prisma.product.count({ where }),
         prisma.product.findMany({
            where,
            select: {
               id: true,
               title: true,
               price: true,
               discount: true,
               stock: true,
               isAvailable: true,
               categories: { select: { title: true } },
               brand: { select: { title: true } },
               _count: { select: { orders: true } },
            },
            /* Same `orderBy` as the table, from the same module. The export
               used to hardcode newest-first, so a sorted screen produced a
               file in a different order — one more way for the CSV to
               disagree with what the admin was looking at. */
            orderBy: buildProductOrderBy(params),
            take: MAX_EXPORT_ROWS,
         }),
      ])

      const lines = [HEADERS.join(',')]

      for (const product of products) {
         lines.push(
            [
               product.id,
               product.title,
               product.price,
               product.discount,
               product.price - product.discount,
               product.stock,
               product._count.orders,
               product.isAvailable,
               product.categories[0]?.title ?? '',
               product.brand?.title ?? '',
            ]
               .map((cell) => csvCell(cell))
               .join(',')
         )
      }

      /* A BOM, because Excel on Windows reads a BOM-less UTF-8 file as the
         system codepage and turns every Persian title into mojibake. */
      const body = `\uFEFF${lines.join('\r\n')}`

      return new NextResponse(body, {
         headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="products.csv"',
            /* Lets the client say «۱۲۴ مورد» without a second count call. */
            'X-Total-Count': String(total),
            'X-Exported-Count': String(products.length),
            'Cache-Control': 'no-store',
         },
      })
   } catch (error) {
      console.error('products export failed', error)
      return NextResponse.json({ message: 'EXPORT_FAILED' }, { status: 500 })
   }
}
