import {
   AttributeValueError,
   normalizeAttributeValue,
   type AttributeValueDraft,
} from '@/lib/attributes'
import type { Prisma } from '@/generated/prisma/client'
import { resolveEffectiveAttributes } from '@/lib/effective-attributes'
import {
   MAX_OPTION_VALUES,
   MAX_VARIANT_OPTIONS,
   MAX_VARIANTS_PER_PRODUCT,
   planVariantSync,
   type VariantPlanErrorCode,
} from '@/lib/variants'

type Tx = Prisma.TransactionClient

/**
 * Transactional catalog sync shared by the admin product routes and the
 * dedicated variant endpoints. Everything here runs inside the caller's
 * transaction, so a product save with options, variants and attribute values
 * is atomic.
 */

export type CatalogSyncErrorCode =
   | 'OPTION_LIMIT_EXCEEDED'
   | 'OPTION_VALUE_LIMIT_EXCEEDED'
   | 'DUPLICATE_OPTION_VALUE'
   | 'DUPLICATE_OPTION_TITLE'
   | 'OPTION_NOT_FOUND'
   | 'VARIANT_LIMIT_EXCEEDED'
   | 'VARIANT_VALUE_NOT_FOUND'
   | 'VARIANT_SHAPE'
   | 'VARIANT_DUPLICATE_COMBINATION'
   | 'VARIANT_COMBINATION_LOCKED'
   | 'DUPLICATE_SKU'
   | 'DUPLICATE_ATTRIBUTE_VALUE'
   | AttributeValueError['code']

export class CatalogSyncError extends Error {
   readonly code: CatalogSyncErrorCode

   constructor(code: CatalogSyncErrorCode) {
      super(code)
      this.code = code
      this.name = 'CatalogSyncError'
   }
}

/** Sync failures the API answers with 409 instead of 400. */
export const CONFLICT_SYNC_CODES: readonly CatalogSyncErrorCode[] = [
   'VARIANT_COMBINATION_LOCKED',
   'DUPLICATE_OPTION_VALUE',
   'DUPLICATE_SKU',
]

/* ------------------------------------------------------------------ *
 * Attribute values
 * ------------------------------------------------------------------ */

/**
 * Replace the product's whole attribute-value set with the given drafts.
 *
 * The wizard always submits the complete set, so "replace" is the honest
 * semantic. A category change never triggers this on its own: the client keeps
 * previously entered values (flagging incompatible ones), which satisfies the
 * "changing categories must not silently erase specs" rule.
 */
export async function syncProductAttributeValues(
   tx: Tx,
   productId: string,
   drafts: readonly AttributeValueDraft[]
): Promise<void> {
   if (drafts.length === 0) {
      await tx.productAttributeValue.deleteMany({ where: { productId } })
      return
   }

   /* One draft per attribute. Two entries for the same definition would each
      normalize to a row with the same (productId, definitionId, optionId) —
      a 500 from the unique index — and there is no meaningful "second value"
      for one attribute of one product. Caught here, before the write, so the
      route can answer 400. */
   const definitionIds = [...new Set(drafts.map((draft) => draft.definitionId))]
   if (definitionIds.length !== drafts.length) {
      throw new CatalogSyncError('DUPLICATE_ATTRIBUTE_VALUE')
   }
   const definitions = await tx.attributeDefinition.findMany({
      where: { id: { in: definitionIds } },
      include: { options: { select: { id: true } } },
   })
   const definitionsById = new Map(definitions.map((d) => [d.id, d]))

   const rows: Prisma.ProductAttributeValueCreateManyInput[] = []
   for (const draft of drafts) {
      const definition = definitionsById.get(draft.definitionId)
      if (!definition) throw new CatalogSyncError('UNKNOWN_DEFINITION')
      let normalized
      try {
         normalized = normalizeAttributeValue(
            {
               definitionId: draft.definitionId,
               text: draft.text ?? null,
               number: draft.number ?? null,
               boolean: draft.boolean ?? null,
               date: draft.date ?? null,
               optionIds: draft.optionIds ?? null,
            },
            {
               id: definition.id,
               type: definition.type,
               options: definition.options,
            }
         )
      } catch (error) {
         /* The pure validator throws its own error class; translate it so
            route handlers only ever deal with CatalogSyncError. Anything
            else is re-thrown untouched so unknown bugs stay visible. */
         if (error instanceof AttributeValueError) {
            throw new CatalogSyncError(error.code)
         }
         throw error
      }
      rows.push(
         ...normalized.map((row) => ({
            productId,
            definitionId: row.definitionId,
            valueText: row.valueText,
            valueNumber: row.valueNumber,
            valueBoolean: row.valueBoolean,
            valueDate: row.valueDate,
            optionId: row.optionId,
         }))
      )
   }

   await tx.productAttributeValue.deleteMany({ where: { productId } })
   if (rows.length > 0) {
      await tx.productAttributeValue.createMany({ data: rows })
   }
}

/** Definition ids of the product that already carry at least one value. */
export async function filledAttributeDefinitionIds(
   tx: Tx,
   productId: string
): Promise<Set<string>> {
   const rows = await tx.productAttributeValue.groupBy({
      by: ['definitionId'],
      where: { productId },
   })
   return new Set(rows.map((row) => row.definitionId))
}

/**
 * Required-attribute gate: names of required attributes (linked to the
 * product's categories, flagged required at link or definition level) that
 * have no value yet. Called before a product flips to PUBLISHED.
 */
export async function findMissingRequiredAttributes(
   tx: Tx,
   productId: string,
   categoryIds: readonly string[]
): Promise<string[]> {
   if (categoryIds.length === 0) return []

   /* Ancestors count, and globals count everywhere. A product in
      «گوشی › سامسونگ» has to satisfy what «گوشی» requires, and a global
      attribute is required in every category. Reading only the direct links —
      which is what this did — made the publish gate disagree with the wizard
      that displayed the field. */
   const nodes = await tx.category.findMany({
      select: { id: true, parentId: true },
   })
   const links = await tx.categoryAttribute.findMany({
      include: {
         attribute: {
            select: {
               id: true,
               name: true,
               key: true,
               type: true,
               unit: true,
               isRequired: true,
               isActive: true,
               isGlobal: true,
               isFilterable: true,
               showOnProductPage: true,
               groupId: true,
            },
         },
      },
   })
   const globals = await tx.attributeDefinition.findMany({
      where: { isGlobal: true },
      select: {
         id: true,
         name: true,
         key: true,
         type: true,
         unit: true,
         isRequired: true,
         isActive: true,
         isGlobal: true,
         isFilterable: true,
         showOnProductPage: true,
         groupId: true,
      },
   })
   const filled = await filledAttributeDefinitionIds(tx, productId)

   return resolveEffectiveAttributes(categoryIds, nodes, links, globals)
      .filter((attribute) => attribute.isRequired)
      .filter((attribute) => !filled.has(attribute.id))
      .map((attribute) => attribute.name)
}

/**
 * The publish gate, asked about the state a save is about to produce.
 *
 * The rule is about the **product**, not about the request: a product that is
 * published after this save must satisfy its required attributes, whether or
 * not this particular request mentioned `status`. Checking only when `status`
 * appears was a real hole — a published product could be stripped of its
 * required attribute values with `PATCH { attributeValues: [] }` and stay
 * published, because the request never said the word "PUBLISHED".
 *
 * `categoryIds` is what the product will be linked to *after* the save; the
 * caller resolves it, since only it knows whether the patch rewrote the links.
 */
export async function findPublishGateViolations(
   tx: Tx,
   productId: string,
   options: {
      /** The status the product will hold once the save commits. */
      resultingStatus: string
      /** Category links as they will stand once the save commits. */
      categoryIds: readonly string[]
   }
): Promise<string[]> {
   if (options.resultingStatus !== 'PUBLISHED') return []
   return findMissingRequiredAttributes(tx, productId, options.categoryIds)
}

/* ------------------------------------------------------------------ *
 * Options & variants
 * ------------------------------------------------------------------ */

export interface OptionValueInput {
   id?: string | null
   value: string
   colorCode?: string | null
}

export interface OptionInput {
   id?: string | null
   title: string
   values: OptionValueInput[]
}

export interface VariantInput {
   id?: string | null
   /** One value string per option, aligned with `options`. */
   values: string[]
   sku?: string | null
   price?: number | null
   discount?: number | null
   stock?: number
   image?: string | null
   isAvailable?: boolean
}

interface SyncVariantsInput {
   options: OptionInput[]
   variants: VariantInput[]
}

/** Option-axis input validation — pure, runs before any write. */
function validateOptionInputs(options: readonly OptionInput[]): void {
   if (options.length > MAX_VARIANT_OPTIONS) {
      throw new CatalogSyncError('OPTION_LIMIT_EXCEEDED')
   }

   const titles = new Set<string>()
   for (const option of options) {
      if (option.values.length > MAX_OPTION_VALUES) {
         throw new CatalogSyncError('OPTION_VALUE_LIMIT_EXCEEDED')
      }
      const title = option.title.trim()
      if (titles.has(title)) throw new CatalogSyncError('DUPLICATE_OPTION_TITLE')
      titles.add(title)

      const seen = new Set<string>()
      for (const value of option.values) {
         const trimmed = value.value.trim()
         if (!trimmed) continue
         if (seen.has(trimmed)) {
            throw new CatalogSyncError('DUPLICATE_OPTION_VALUE')
         }
         seen.add(trimmed)
      }
   }
}

/** Variant input validation: cap + unique SKUs. */
function validateVariantInputs(
   variants: readonly VariantInput[]
): void {
   if (variants.length > MAX_VARIANTS_PER_PRODUCT) {
      throw new CatalogSyncError('VARIANT_LIMIT_EXCEEDED')
   }

   const skus = new Set<string>()
   for (const variant of variants) {
      if (!variant.sku) continue
      if (skus.has(variant.sku)) throw new CatalogSyncError('DUPLICATE_SKU')
      skus.add(variant.sku)
   }
}

/** Stable signature of a set of option-value ids (order-insensitive). */
function combinationSignature(keys: readonly string[]): string {
   return [...keys].toSorted((a, b) => a.localeCompare(b)).join('|')
}

/**
 * Resolve every desired variant's value strings to real `ProductOptionValue`
 * ids, aligned per option index. Unknown value → 400-class error, never a
 * silent skip.
 */
async function resolveDesiredVariants(
   tx: Tx,
   productId: string,
   variants: readonly VariantInput[],
   optionCount: number
) {
   const syncedOptions = await tx.productOption.findMany({
      where: { productId },
      orderBy: { sortOrder: 'asc' },
      include: { values: { orderBy: { sortOrder: 'asc' } } },
   })
   if (syncedOptions.length !== optionCount) {
      throw new CatalogSyncError('VARIANT_SHAPE')
   }

   const desired = []
   for (const variant of variants) {
      if (variant.values.length !== optionCount) {
         throw new CatalogSyncError('VARIANT_SHAPE')
      }
      const valueKeys: string[] = []
      for (let index = 0; index < optionCount; index += 1) {
         const option = syncedOptions[index]
         const wanted = variant.values[index]?.trim()
         const match = option.values.find((value) => value.value === wanted)
         if (!match) throw new CatalogSyncError('VARIANT_VALUE_NOT_FOUND')
         valueKeys.push(match.id)
      }
      desired.push({
         id: variant.id ?? null,
         valueKeys,
         sku: variant.sku ?? null,
         price: variant.price ?? null,
         discount: variant.discount ?? null,
         stock: variant.stock ?? 0,
         image: variant.image ?? null,
         isAvailable: variant.isAvailable ?? true,
      })
   }
   return desired
}

/** Existing variants + how many order lines reference each one. */
async function loadVariantDiffState(tx: Tx, productId: string) {
   const existingRows = await tx.productVariant.findMany({
      where: { productId },
      include: {
         optionValues: { select: { optionValueId: true } },
      },
   })
   const existingIds = existingRows.map((row) => row.id)
   const orderRefs =
      existingIds.length > 0
         ? await tx.orderItem.groupBy({
            by: ['variantId'],
            where: { variantId: { in: existingIds } },
            _count: { _all: true },
         })
         : []
   const orderRefCount = new Map(
      orderRefs.map((row) => [row.variantId ?? '', row._count._all])
   )

   return existingRows.map((row) => ({
      id: row.id,
      valueKeys: row.optionValues.map((link) => link.optionValueId),
      sku: row.sku,
      price: row.price,
      discount: row.discount,
      stock: row.stock,
      image: row.image,
      isAvailable: row.isAvailable,
      orderRefCount: orderRefCount.get(row.id) ?? 0,
   }))
}

async function applyVariantPlan(
   tx: Tx,
   productId: string,
   plan: ReturnType<typeof planVariantSync>,
   existingValueKeys: Map<string, string[]>
): Promise<void> {
   for (const create of plan.creates) {
      await tx.productVariant.create({
         data: {
            productId,
            sku: create.sku,
            price: create.price,
            discount: create.discount,
            stock: create.stock,
            image: create.image,
            isAvailable: create.isAvailable,
            optionValues: {
               create: create.valueKeys.map((optionValueId) => ({
                  optionValueId,
               })),
            },
         },
      })
   }

   for (const update of plan.updates) {
      const variant = update.variant
      /* Update ids always come from the rows the map is built from. */
      /* v8 ignore next 1 -- the `?? []` fallback is type-level only. */
      const currentKeys = existingValueKeys.get(update.id) ?? []
      const combinationChanged =
         combinationSignature(currentKeys) !==
         combinationSignature(variant.valueKeys)

      await tx.productVariant.update({
         where: { id: update.id },
         data: {
            sku: variant.sku,
            price: variant.price,
            discount: variant.discount,
            stock: variant.stock,
            image: variant.image,
            isAvailable: variant.isAvailable,
            ...(combinationChanged
               ? {
                    optionValues: {
                       deleteMany: {},
                       create: variant.valueKeys.map((optionValueId) => ({
                          optionValueId,
                       })),
                    },
                 }
               : {}),
         },
      })
   }

   if (plan.deletes.length > 0) {
      /* Cart rows point at variants with `onDelete: SetNull`; when a NULL
         line for the same product already exists, SetNull would collide with
         the NULLS-NOT-DISTINCT unique index. Those lines are unpurchasable
         anyway, so drop them first. Order history has no FK and is untouched. */
      await tx.cartItem.deleteMany({
         where: { variantId: { in: plan.deletes } },
      })
      await tx.productVariant.deleteMany({ where: { id: { in: plan.deletes } } })
   }
   if (plan.husks.length > 0) {
      /* Order history references these variants: they stay (history must not
         break) but can never be sold again. */
      await tx.productVariant.updateMany({
         where: { id: { in: plan.husks } },
         data: { stock: 0, isAvailable: false },
      })
   }
}

/**
 * Sync a product's variant axes and variants atomically.
 *
 * Order of operations matters:
 * 1. validate caps and duplicates in the input;
 * 2. sync `ProductOption`/`ProductOptionValue` rows (creating, updating and
 *    deleting; deleting cascades links);
 * 3. reload the surviving state and plan the variant diff with the pure
 *    `planVariantSync` (duplicate combinations, caps and the order-history
 *    guard all live there);
 * 4. apply creates / updates / deletes / husks.
 */
export async function syncProductVariants(
   tx: Tx,
   productId: string,
   input: SyncVariantsInput
): Promise<void> {
   validateOptionInputs(input.options)
   validateVariantInputs(input.variants)
   await syncOptions(tx, productId, input.options)

   const desired = await resolveDesiredVariants(
      tx,
      productId,
      input.variants,
      input.options.length
   )
   const existing = await loadVariantDiffState(tx, productId)

   const plan = planVariantSync(
      desired,
      existing,
      input.options.length
   )

  if (plan.errors.length > 0) {
     const planErrorToApiCode: Record<VariantPlanErrorCode, CatalogSyncErrorCode> = {
        SHAPE: 'VARIANT_SHAPE',
        DUPLICATE_COMBINATION: 'VARIANT_DUPLICATE_COMBINATION',
        LIMIT_EXCEEDED: 'VARIANT_LIMIT_EXCEEDED',
        COMBINATION_LOCKED: 'VARIANT_COMBINATION_LOCKED',
     }
     throw new CatalogSyncError(planErrorToApiCode[plan.errors[0]])
  }

   await applyVariantPlan(
      tx,
      productId,
      plan,
      new Map(existing.map((row) => [row.id, row.valueKeys]))
   )
}

/**
 * Create/update/delete `ProductOption` rows and their values. Values are
 * matched by id first, then by value string, so a wizard that renames an
 * option title keeps the existing variant links intact.
 */
async function syncOptions(
   tx: Tx,
   productId: string,
   options: readonly OptionInput[]
): Promise<void> {
   const existing = await tx.productOption.findMany({
      where: { productId },
      include: { values: true },
   })
   const existingById = new Map(existing.map((option) => [option.id, option]))

   const keptIds = new Set<string>()

   for (const [index, option] of options.entries()) {
      const current = option.id ? existingById.get(option.id) : undefined
      if (current) {
         keptIds.add(current.id)
         await syncExistingOption(tx, current.id, current.values, option, index)
      } else {
         const created = await tx.productOption.create({
            data: { productId, title: option.title.trim(), sortOrder: index },
         })
         keptIds.add(created.id)
         await createOptionValues(tx, created.id, option.values)
      }
   }

   const stale = existing.filter((option) => !keptIds.has(option.id))
   if (stale.length > 0) {
      await tx.productOption.deleteMany({
         where: { id: { in: stale.map((option) => option.id) } },
      })
   }
}

async function createOptionValues(
   tx: Tx,
   optionId: string,
   values: readonly OptionValueInput[]
): Promise<void> {
   /* Blank values are "not filled in" — same semantics as the validation
      layer, so they never reach the database. */
   const rows = values
      .map((value, valueIndex) => ({
         optionId,
         value: value.value.trim(),
         colorCode: value.colorCode ?? null,
         sortOrder: valueIndex,
      }))
      .filter((row) => row.value.length > 0)
   if (rows.length === 0) return
   await tx.productOptionValue.createMany({ data: rows })
}

async function syncExistingOption(
   tx: Tx,
   optionId: string,
   currentValues: readonly { id: string; value: string }[],
   option: OptionInput,
   index: number
): Promise<void> {
   const title = option.title.trim()
   const keptValues = new Set<string>()

   for (const [valueIndex, value] of option.values.entries()) {
      const trimmed = value.value.trim()
      /* Blank values are "not filled in" — never stored, never kept. */
      if (!trimmed) continue
      const byId = value.id
         ? currentValues.find((entry) => entry.id === value.id)
         : undefined
      const byValue = byId
         ? undefined
         : currentValues.find((entry) => entry.value === trimmed)
      const match = byId ?? byValue

      if (match) {
         keptValues.add(match.id)
         await tx.productOptionValue.update({
            where: { id: match.id },
            data: {
               value: trimmed,
               colorCode: value.colorCode ?? null,
               sortOrder: valueIndex,
            },
         })
      } else {
         const created = await tx.productOptionValue.create({
            data: {
               optionId,
               value: trimmed,
               colorCode: value.colorCode ?? null,
               sortOrder: valueIndex,
            },
         })
         keptValues.add(created.id)
      }
   }

   const stale = currentValues.filter((entry) => !keptValues.has(entry.id))
   if (stale.length > 0) {
      await tx.productOptionValue.deleteMany({
         where: { id: { in: stale.map((entry) => entry.id) } },
      })
   }

   const current = await tx.productOption.findUnique({
      where: { id: optionId },
      select: { title: true, sortOrder: true },
   })
   if (current && (current.title !== title || current.sortOrder !== index)) {
      await tx.productOption.update({
         where: { id: optionId },
         data: { title, sortOrder: index },
      })
   }
}