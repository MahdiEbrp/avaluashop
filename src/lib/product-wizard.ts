import type { AttributeTypeName } from '@/lib/attributes'
import type { VariantRowDraft } from '@/lib/variants'

/* ------------------------------------------------------------------ *
 * The product wizard's specs & variants step.
 *
 * Three conversions live here, all pure and all tested in isolation:
 *  1. hydration  — the stored Prisma rows (`initialData`) become the flat
 *                  draft shapes the react-hook-form values use;
 *  2. submission — the drafts become the exact bodies
 *                  `POST/PATCH /api/admin/products[/:id]` accept;
 *  3. gating     — the filled-definition ids feed
 *                  `missingRequiredAttributeNames`.
 *
 * Draft shapes intentionally allow `undefined` (empty input) everywhere;
 * the submission side decides what "empty" means per field so a half-typed
 * form never sends a broken payload.
 * ------------------------------------------------------------------ */

export interface AttributeDraft {
   definitionId: string
   text?: string
   number?: number
   boolean?: boolean
   /** `yyyy-mm-dd`, the value of `<input type="date">`. */
   date?: string
   optionIds?: string[]
}

export interface OptionValueDraft {
   id?: string
   value: string
   colorCode?: string
}

export interface OptionAxisDraft {
   id?: string
   title: string
   values: OptionValueDraft[]
}

/* ------------------------------------------------------------------ *
 * Stored-row shapes (structural — the Prisma payloads are assignable)
 * ------------------------------------------------------------------ */

export interface StoredAttributeValueRow {
   definitionId: string
   valueText: string | null
   valueNumber: number | null
   valueBoolean: boolean | null
   valueDate: Date | string | null
   option: { id: string } | null
}

export interface StoredOptionRow {
   id: string
   title: string
   values: { id: string; value: string; colorCode: string | null }[]
}

export interface StoredVariantRow {
   id: string
   sku: string | null
   price: number | null
   discount: number | null
   stock: number
   isAvailable: boolean
   image?: string | null
   optionValues: {
      optionValue: { id: string; value: string; option: { id: string } }
   }[]
}

/** One definition as `GET /api/admin/attributes` returns it. */
export interface AdminAttributeDefinition {
   id: string
   name: string
   type: AttributeTypeName
   unit: string | null
   isFilterable: boolean
   isRequired: boolean
   isActive: boolean
   showOnProductPage: boolean
   options: {
      id: string
      label: string
      value: string
      colorCode: string | null
      sortOrder: number
   }[]
   categories: { categoryId: string; isRequired: boolean }[]
   /** Flattened from `group`; the wizard groups its field list by it. */
   group?: { id: string; name: string; sortOrder: number } | null
   /** Applies in every category; never inherited from one. */
   isGlobal?: boolean
   /**
    * Titles of the categories this attribute is linked to, so a field that
    * only applies through an ancestor can say «از دستهٔ موبایل» instead of
    * appearing without explanation next to fields linked to the leaf.
    */
   categoryLabels?: { categoryId: string; title: string }[]
}

/* ------------------------------------------------------------------ *
 * Hydration (edit mode)
 * ------------------------------------------------------------------ */

/**
 * Group stored attribute rows into one draft per definition. MULTI_SELECT
 * definitions store one row per chosen option — those rows collapse into a
 * single draft with every option id.
 */
export function attributeDraftsFromRows(
   rows?: readonly StoredAttributeValueRow[]
): AttributeDraft[] {
   const byDefinition = new Map<string, AttributeDraft>()

   for (const row of rows ?? []) {
      let draft = byDefinition.get(row.definitionId)
      if (!draft) {
         draft = { definitionId: row.definitionId }
         byDefinition.set(row.definitionId, draft)
      }
      if (row.valueText) draft.text = row.valueText
      if (row.valueNumber !== null) draft.number = row.valueNumber
      if (row.valueBoolean !== null) draft.boolean = row.valueBoolean
      if (row.valueDate) {
         draft.date = new Date(row.valueDate).toISOString().slice(0, 10)
      }
      if (row.option) {
         draft.optionIds = [...(draft.optionIds ?? []), row.option.id]
      }
   }

   return [...byDefinition.values()]
}

/** Stored option axes → wizard axis drafts (ids kept for update matching). */
export function optionAxesFromOptions(
   options?: readonly StoredOptionRow[]
): OptionAxisDraft[] {
   return (options ?? []).map((option) => ({
      id: option.id,
      title: option.title,
      values: option.values.map((value) => ({
         id: value.id,
         value: value.value,
         ...(value.colorCode ? { colorCode: value.colorCode } : {}),
      })),
   }))
}

/**
 * Stored variants → wizard matrix rows. Each row's `values` align with the
 * axes produced by `optionAxesFromOptions(options)` — one value string per
 * axis, `''` when the variant does not offer that axis (should not happen,
 * but a gap must never shift the remaining values).
 */
export function variantRowsFromVariants(
   options?: readonly StoredOptionRow[],
   variants?: readonly StoredVariantRow[]
): VariantRowDraft[] {
   const axes = options ?? []

   return (variants ?? []).map((variant) => ({
      id: variant.id,
      values: axes.map((axis) => {
         const link = variant.optionValues.find(
            (entry) => entry.optionValue.option.id === axis.id
         )
         return link?.optionValue.value ?? ''
      }),
      sku: variant.sku ?? undefined,
      price: variant.price ?? undefined,
      discount: variant.discount ?? undefined,
      stock: variant.stock,
      isAvailable: variant.isAvailable,
      image: variant.image ?? undefined,
   }))
}

/* ------------------------------------------------------------------ *
 * Submission payloads
 * ------------------------------------------------------------------ */

export interface ApiAttributeValueDraft {
   definitionId: string
   text?: string
   number?: number
   boolean?: boolean
   date?: string
   optionIds?: string[]
}

export interface ApiOptionInput {
   id: string | null
   title: string
   values: { id: string | null; value: string; colorCode?: string }[]
}

export interface ApiVariantInput {
   id: string | null
   values: string[]
   sku: string | null
   price: number | null
   discount: number | null
   stock: number
   isAvailable: boolean
   image: string | null
}

/** Drop drafts without any usable value; normalise every kept field. */
export function toApiAttributeValues(
   drafts: readonly AttributeDraft[] | undefined
): ApiAttributeValueDraft[] {
   const out: ApiAttributeValueDraft[] = []

   for (const draft of drafts ?? []) {
      const entry: ApiAttributeValueDraft = { definitionId: draft.definitionId }
      const text = draft.text?.trim()
      if (text) entry.text = text
      if (typeof draft.number === 'number' && Number.isFinite(draft.number)) {
         entry.number = draft.number
      }
      if (typeof draft.boolean === 'boolean') entry.boolean = draft.boolean
      if (draft.date) entry.date = draft.date
      if (draft.optionIds && draft.optionIds.length > 0) {
         entry.optionIds = [...draft.optionIds]
      }
      /* More than just the id means at least one value survived. */
      if (Object.keys(entry).length > 1) out.push(entry)
   }

   return out
}

interface AxisPlan {
   axes: ApiOptionInput[]
   /** Raw (untrimmed) axis indexes that survived, in output order. */
   rawIndexes: number[]
}

function planAxes(options: readonly OptionAxisDraft[] | undefined): AxisPlan {
   const axes: ApiOptionInput[] = []
   const rawIndexes: number[] = []

   for (const [index, axis] of (options ?? []).entries()) {
      const title = axis.title.trim()
      const values = axis.values.flatMap((value) => {
         const trimmed = value.value.trim()
         if (!trimmed) return []
         return [
            {
               id: value.id ?? null,
               value: trimmed,
               ...(value.colorCode ? { colorCode: value.colorCode } : {}),
            },
         ]
      })
      if (!title || values.length === 0) continue
      rawIndexes.push(index)
      axes.push({ id: axis.id ?? null, title, values })
   }

   return { axes, rawIndexes }
}

/** Clean option axes for the API; axes without title or values are dropped. */
export function toApiOptions(
   options: readonly OptionAxisDraft[] | undefined
): ApiOptionInput[] {
   return planAxes(options).axes
}

/**
 * Matrix rows for the API. Rows stay positionally aligned with the RAW axis
 * list (the wizard rebuilds them on every axis change); axes dropped by
 * `planAxes` are removed from every row here, and rows left with a gap or an
 * empty value are skipped — the server rejects partial combinations, so a
 * half-filled matrix simply does not travel.
 */
export function toApiVariants(
   options?: readonly OptionAxisDraft[],
   rows?: readonly VariantRowDraft[]
): ApiVariantInput[] {
   const { rawIndexes } = planAxes(options)
   if (rawIndexes.length === 0) return []

   const out: ApiVariantInput[] = []
   for (const row of rows ?? []) {
      const values = rawIndexes
         .map((rawIndex) => (row.values[rawIndex] ?? '').trim())
         .filter(Boolean)
      if (values.length !== rawIndexes.length) continue
      out.push(normalizeVariantRow(row, values))
   }

   return out
}

/**
 * One wizard row as the API wants it: trims the text fields, drops zeroes to
 * null (the server reads null as "inherit the product") and keeps an empty
 * value string out of the payload entirely.
 */
function normalizeVariantRow(
   row: VariantRowDraft,
   values: string[]
): ApiVariantInput {
   const sku = row.sku?.trim()
   const image = row.image?.trim()
   return {
      id: row.id ?? null,
      values,
      sku: sku || null,
      price: row.price && row.price > 0 ? row.price : null,
      discount: row.discount && row.discount > 0 ? row.discount : null,
      stock: row.stock && row.stock > 0 ? row.stock : 0,
      isAvailable: row.isAvailable ?? true,
      image: image || null,
   }
}

/** Ids of definitions that already carry a value (required-gate input). */
export function filledAttributeDefinitionIds(
   drafts?: readonly AttributeDraft[]
): Set<string> {
   return new Set(
      toApiAttributeValues(drafts).map((draft) => draft.definitionId)
   )
}
