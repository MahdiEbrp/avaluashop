import { recordAudit } from '@/lib/audit'
import { CATALOG_TAG } from '@/lib/catalog'
import prisma from '@/lib/prisma'
import { adminId } from '@/lib/require-admin'
import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { z } from 'zod'

/**
 * Bulk state changes for the products table.
 *
 * Two actions, and deliberately only two: the ones that are a single column on
 * the `Product` row and mean the same thing for every selected item. Anything
 * that needs a per-product decision (editing price, changing variants) is not a
 * bulk action wearing a checkbox — it is N edits, and doing them behind one
 * click is how a wrong price reaches 200 products before anyone notices.
 *
 * The response counts what *actually* changed. `updateMany` returns a count, but
 * the count alone cannot tell «5 rows matched» from «5 rows needed changing», so
 * the ids are resolved first and the audit trail records the real before/after.
 */

export const BULK_LIMIT = 200

const bulkSchema = z.object({
   ids: z
      .array(z.string().min(1))
      .min(1, 'حداقل یک محصول باید انتخاب شود')
      .max(
         BULK_LIMIT,
         `حداکثر ${BULK_LIMIT.toLocaleString('fa-IR')} محصول در هر عملیات`
      ),
   action: z.enum(['publish', 'unpublish']),
})

function unauthorized() {
   return NextResponse.json({ error: 'دسترسی غیرمجاز' }, { status: 401 })
}

export async function POST(req: Request) {
   const admin = adminId(req)
   if (!admin) return unauthorized()

   let body: unknown
   try {
      body = await req.json()
   } catch {
      return NextResponse.json({ error: 'بدنهٔ درخواست معتبر نیست' }, { status: 400 })
   }

   /* No `try`/`catch` around `parse`: the only error it throws is `ZodError`,
      and re-throwing the rest was a branch nothing could reach — which is a
      branch that never gets tested, and a re-throw that never fires is a
      safety net that must not be trusted. `safeParse` says the same thing
      without a line of unreachable code. */
   const parsed = bulkSchema.safeParse(body)
   if (!parsed.success) {
      /* Every member of the schema carries its own Persian message, so the
         first issue is always a sentence the admin can act on. */
      return NextResponse.json(
         { error: parsed.error.issues[0].message },
         { status: 400 }
      )
   }

   const { ids, action } = parsed.data
   const nextAvailable = action === 'publish'

   /* Read the rows we are about to touch. Two reasons this is not a single
      `updateMany`: the ids may include a product deleted between the click and
      the request, and `updatedCount` must mean «changed», not «matched». */
   const existing = await prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, isAvailable: true },
   })

   const changing = existing.filter((row) => row.isAvailable !== nextAvailable)

   if (changing.length === 0) {
      return NextResponse.json({
         updated: 0,
         skipped: ids.length - existing.length,
         unchanged: existing.length,
      })
   }

   const changedIds = changing.map((row) => row.id)

   await prisma.$transaction(async (tx) => {
      await tx.product.updateMany({
         where: { id: { in: changedIds } },
         data: { isAvailable: nextAvailable },
      })

      /* One audit row per product, not per request: the trail is read
         per-entity («what happened to this product?»), and a single row with a
         list of ids would answer that question for none of them. */
      for (const row of changing) {
         await recordAudit(tx, {
            actorId: admin,
            actorRole: 'admin',
            action: nextAvailable ? 'PRODUCT_PUBLISH' : 'PRODUCT_UNPUBLISH',
            entityType: 'Product',
            entityId: row.id,
            changes: {
               isAvailable: { from: row.isAvailable, to: nextAvailable },
            },
            metadata: { via: 'bulk' },
         })
      }
   })

   revalidateTag(CATALOG_TAG, { expire: 0 })

   return NextResponse.json({
      updated: changing.length,
      unchanged: existing.length - changing.length,
      /* Selected ids that no longer exist — a stale tab, or a concurrent delete.
         Reported rather than treated as an error: the other rows still changed
         and the admin should be told what did not. */
      skipped: ids.length - existing.length,
   })
}
