
/**
 * Moves the legacy free-form `Product.metadata` spec pairs into real
 * `ProductAttributeValue` rows.
 *
 * Before the specs redesign, an admin could only describe a product in a JSON
 * blob of label/value pairs. The product page still reads them as «سایر
 * مشخصات» when a product has no attribute values — which means those products
 * cannot be filtered, cannot be required, and never appear in the facet
 * sidebar. This script gives each pair a home.
 *
 * What it does, per product with a non-empty `metadata`:
 *
 *   1. For every scalar entry, find or create an `AttributeDefinition` whose
 *      **name** equals the label. Definitions are global to the catalogue, so
 *      two products that both say «جنس» share one.
 *   2. Write a `ProductAttributeValue`: `TEXT` for strings, `NUMBER` for
 *      numbers, `BOOLEAN` for booleans.
 *   3. Leave `metadata` in place. Dropping the column is a separate, later
 *      decision — and the script has to be re-runnable, which it cannot be if
 *      it destroys its own input.
 *
 * Idempotent: a pair that already has a value is skipped, so running it twice
 * changes nothing the second time.
 *
 *   npx tsx scripts/migrate-product-metadata.ts --dry-run
 *   npx tsx scripts/migrate-product-metadata.ts --apply
 */
/* The generated client, not `@prisma/client`: this project generates to
   `src/generated/prisma` (see `prisma.config.ts`), and `@prisma/client` is the
   un-generated shim. */
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client'
import {
   keyFromLabel,
   type SpecPair,
   skippedLabels,
   specPairs,
} from './product-metadata-rules'

const DRY_RUN = !process.argv.includes('--apply')

export const prisma = new PrismaClient({
   adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL ?? '' }),
})

interface Report {
   productsScanned: number
   productsWithMetadata: number
   definitionsCreated: number
   valuesCreated: number
   valuesSkippedExisting: number
   skipped: { productId: string; labels: string[] }[]
}

/** The definition type a migrated pair gets. */
function typeFor(pair: SpecPair): 'NUMBER' | 'BOOLEAN' | 'TEXT' {
   if (pair.number !== undefined) return 'NUMBER'
   if (pair.boolean !== undefined) return 'BOOLEAN'

   return 'TEXT'
}

/**
 * Find the definition for a label, or make one.
 *
 * A collision gets a suffix rather than hijacking the other definition's key:
 * keys are unique and never renamed silently, because saved values and
 * storefront filters point at them.
 */
async function ensureDefinition(
   label: string,
   pair: SpecPair,
   ids: Map<string, string>,
   usedKeys: Set<string>,
   report: Report
): Promise<string> {
   const existing = ids.get(label)

   if (existing !== undefined) return existing

   const base = keyFromLabel(label) || 'attribute'
   let key = base
   let suffix = 2

   while (usedKeys.has(key)) {
      key = `${base}_${suffix}`
      suffix += 1
   }

   usedKeys.add(key)
   report.definitionsCreated += 1

   if (DRY_RUN) {
      /* Nothing is written in a dry run, so the id is a placeholder — only its
         presence matters for the rest of the loop. */
      const placeholder = `dry:${key}`
      ids.set(label, placeholder)
      console.log(`  + would create definition «${label}» (${key})`)

      return placeholder
   }

   const created = await prisma.attributeDefinition.create({
      data: {
         name: label,
         key,
         type: typeFor(pair),
         /* A migrated value is a spec line, not a filter: guessing
            `isFilterable` would put a facet in the sidebar that nobody asked
            for. */
         isFilterable: false,
         isRequired: false,
         showOnProductPage: true,
      },
      select: { id: true },
   })

   ids.set(label, created.id)
   console.log(`  + created definition «${label}» (${key})`)

   return created.id
}

/** One product's pairs, migrated. Returns nothing; the report is the output. */
async function migrateProduct(
   product: {
      id: string
      metadata: unknown
      attributeValues: { definitionId: string }[]
   },
   ids: Map<string, string>,
   usedKeys: Set<string>,
   report: Report
) {
   const pairs = specPairs(product.metadata)

   if (pairs.length === 0) {
      const skipped = skippedLabels(product.metadata)

      if (skipped.length > 0) {
         report.skipped.push({ productId: product.id, labels: skipped })
      }

      return
   }

   report.productsWithMetadata += 1

   const already = new Set(product.attributeValues.map((value) => value.definitionId))

   for (const pair of pairs) {
      const definitionId = await ensureDefinition(
         pair.label,
         pair,
         ids,
         usedKeys,
         report
      )

      if (already.has(definitionId)) {
         report.valuesSkippedExisting += 1
         continue
      }

      if (!DRY_RUN) {
         await prisma.productAttributeValue.create({
            data: {
               productId: product.id,
               definitionId,
               valueText: pair.text ?? null,
               valueNumber: pair.number ?? null,
               valueBoolean: pair.boolean ?? null,
            },
         })
      }

      report.valuesCreated += 1
   }
}

function printReport(report: Report) {
   console.log('')
   console.log(DRY_RUN ? 'DRY RUN — nothing was written.' : 'Applied.')
   console.log(`  products scanned       ${report.productsScanned}`)
   console.log(`  with metadata          ${report.productsWithMetadata}`)
   console.log(`  definitions created    ${report.definitionsCreated}`)
   console.log(`  values created         ${report.valuesCreated}`)
   console.log(`  values already present ${report.valuesSkippedExisting}`)

   if (report.skipped.length > 0) {
      console.log(`  pairs skipped          ${report.skipped.length} product(s)`)
      for (const entry of report.skipped) {
         console.log(`    ${entry.productId}: ${entry.labels.join(', ')}`)
      }
   }

   if (DRY_RUN) console.log('\nRe-run with --apply to write.')
}

export async function main() {
   const report: Report = {
      productsScanned: 0,
      productsWithMetadata: 0,
      definitionsCreated: 0,
      valuesCreated: 0,
      valuesSkippedExisting: 0,
      skipped: [],
   }

   const products = await prisma.product.findMany({
      select: {
         id: true,
         metadata: true,
         attributeValues: { select: { definitionId: true } },
      },
      orderBy: { id: 'asc' },
   })

   report.productsScanned = products.length

   /* One lookup for the whole run: label → definition id, seeded with every
      existing definition so a re-run finds them. */
   const ids = new Map<string, string>()
   const definitions = await prisma.attributeDefinition.findMany({
      select: { id: true, name: true, key: true },
   })

   for (const definition of definitions) {
      ids.set(definition.name, definition.id)
   }

   const usedKeys = new Set(definitions.map((definition) => definition.key))

   for (const product of products) {
      await migrateProduct(product, ids, usedKeys, report)
   }

   printReport(report)
}
