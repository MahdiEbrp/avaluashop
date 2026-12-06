import { getPriceBreakdown } from '@/lib/price'
import type { VariantSelection } from '@/types/product'

/**
 * Pure variant logic shared by the admin wizard, the admin API and the
 * storefront sales paths.
 *
 * Model recap (see `prisma/schema.prisma`):
 * - `ProductOption` is a buyable axis (رنگ, سایز) of ONE product.
 * - `ProductOptionValue` is one value of an axis (مشکی, ۴۰).
 * - `ProductVariant` is one combination of option values with its own stock,
 *   SKU and optional price/discount/image overrides.
 *
 * This file contains NO database access — everything is deterministic so the
 * wizard can preview combinations in the browser with the exact same code the
 * server validates with.
 */

/** Hard cap on variant axes per product (رنگ + سایز + حافظه). */
export const MAX_VARIANT_OPTIONS = 3
/** Hard cap on values per axis — guards against accidental cartesian bombs. */
export const MAX_OPTION_VALUES = 50
/** Hard cap on generated variants per product. */
export const MAX_VARIANTS_PER_PRODUCT = 200
/** Above this many generated combinations the wizard asks for confirmation. */
export const VARIANT_CONFIRM_THRESHOLD = 20

export interface VariantOptionValueDraft {
   value: string
   colorCode?: string | null
}

export interface VariantOptionDraft {
   title: string
   values: VariantOptionValueDraft[]
}

/** One cartesian cell: one value index per option, in option order. */
export interface VariantCombination {
   /** Index into each option's values array, aligned with the options input. */
   valueIndexes: number[]
   /** Human label, «مشکی / ۲۵۶GB» style. */
   label: string
   /** Stable duplicate-detection key for the cell. */
   signature: string
}

/**
 * The cartesian product of all option values. Options with zero values make
 * the whole product empty (nothing buyable can be generated). Returns `[]`
 * when there are no options at all.
 */
export function buildCombinations(
   options: readonly Pick<VariantOptionDraft, 'title' | 'values'>[]
): VariantCombination[] {
   if (options.length === 0) return []

   let cells: VariantCombination[] = [
      { valueIndexes: [], label: '', signature: '' },
   ]
   for (const option of options) {
      const next: VariantCombination[] = []
      for (const cell of cells) {
         for (let index = 0; index < option.values.length; index += 1) {
            const valueIndexes = [...cell.valueIndexes, index]
            next.push({
               valueIndexes,
               /* valueIndexes are built from this exact `options` array, so
                  direct indexing cannot go out of bounds. */
               label: valueIndexes
                  .map(
                     (valueIndex, optionIndex) =>
                        options[optionIndex].values[valueIndex].value
                  )
                  .filter(Boolean)
                  .join(' / '),
               signature: valueIndexes.join(','),
            })
         }
      }
      cells = next
   }

   return cells
}

/**
 * Number of combinations WITHOUT materialising them — a product with 3 options
 * × 50 values would otherwise allocate 125 000 cells just to be told "too
 * many". Clamped at `MAX_VARIANTS_PER_PRODUCT + 1` so callers can distinguish
 * "over the cap" cheaply.
 */
export function countCombinations(
   options: readonly Pick<VariantOptionDraft, 'values'>[]
): number {
   let total = 1
   for (const option of options) {
      total *= option.values.length
      if (total > MAX_VARIANTS_PER_PRODUCT) return MAX_VARIANTS_PER_PRODUCT + 1
   }
   return total
}

/** True when generating these options would exceed the variant cap. */
export function exceedsVariantCap(
   options: readonly Pick<VariantOptionDraft, 'values'>[]
): boolean {
   return countCombinations(options) > MAX_VARIANTS_PER_PRODUCT
}

/* ------------------------------------------------------------------ *
 * Effective sale resolution — the single source of truth for price/stock
 * ------------------------------------------------------------------ */

export interface SaleBase {
   price: number
   discount: number
   stock: number
   isAvailable: boolean
}

export interface VariantSaleSlice {
   /** Null price/discount means "inherit the product-level value". */
   price: number | null
   discount: number | null
   stock: number
   isAvailable: boolean
}

export interface EffectiveSale extends ReturnType<typeof getPriceBreakdown> {
   hasVariants: boolean
   stock: number
   isAvailable: boolean
}

/** Clamp a variant discount to its own (possibly overridden) price. */
function effectivePriceAndDiscount(
   base: SaleBase,
   slice: Pick<VariantSaleSlice, 'price' | 'discount'>
): { price: number; discount: number } {
   const price = slice.price ?? base.price
   const discount = Math.min(
      Math.max(0, slice.discount ?? base.discount),
      price
   )
   return { price, discount }
}

/**
 * Resolve the sellable price/discount of ONE variant against the product base.
 * Used by the PDP buy box and the checkout line normalisation.
 */
export function resolveVariantSale(
   base: SaleBase,
   variant: VariantSaleSlice
): EffectiveSale {
   const { price, discount } = effectivePriceAndDiscount(base, variant)
   const breakdown = getPriceBreakdown(price, discount)
   return {
      ...breakdown,
      hasVariants: true,
      stock: Math.max(0, Math.floor(variant.stock)),
      isAvailable: base.isAvailable && variant.isAvailable,
   }
}

/**
 * Resolve the product-level sale view used by cards, listing and search.
 *
 * Without variants the product columns ARE the source of truth (the
 * "virtual default variant"). With variants, `Product.stock` is ignored for
 * sales: stock is the sum of the available variants, availability requires at
 * least one available variant, and the displayed price is the cheapest
 * variant's («از … تومان» semantics) so a card never shows a price that
 * cannot be bought.
 */
export function resolveEffectiveSale(
   base: SaleBase,
   variants?: readonly VariantSaleSlice[] | null
): EffectiveSale {
   const usable = (variants ?? []).filter(
      (variant) => variant && Number.isFinite(variant.stock)
   )

   if (usable.length === 0) {
      const breakdown = getPriceBreakdown(base.price, base.discount)
      return {
         ...breakdown,
         hasVariants: false,
         stock: Math.max(0, Math.floor(base.stock)),
         isAvailable: base.isAvailable,
      }
   }

   /* `usable` is non-empty here, so the first variant always seeds the
      comparison (every finite final price beats +Infinity). Ties keep the
      first variant, exactly like the previous null-check version. */
   let cheapestFinal = Number.POSITIVE_INFINITY
   let cheapestPrice = 0
   let cheapestDiscount = 0
   let stock = 0
   let anyAvailable = false
   for (const variant of usable) {
      if (!variant.isAvailable) continue
      anyAvailable = true
      stock += Math.max(0, Math.floor(variant.stock))
      const resolved = effectivePriceAndDiscount(base, variant)
      const final = resolved.price - resolved.discount
      if (final < cheapestFinal) {
         cheapestFinal = final
         cheapestPrice = resolved.price
         cheapestDiscount = resolved.discount
      }
   }

   /* Nothing is buyable, so there is no «cheapest buyable» to advertise. The
      product's own price is the only honest number, and `isAvailable: false`
      below tells the UI not to offer a buy action. */
   if (!anyAvailable) {
      const breakdown = getPriceBreakdown(base.price, base.discount)
      return {
         ...breakdown,
         hasVariants: true,
         stock: 0,
         isAvailable: false,
      }
   }

   const breakdown = getPriceBreakdown(cheapestPrice, cheapestDiscount)
   return {
      ...breakdown,
      hasVariants: true,
      stock,
      isAvailable: base.isAvailable && anyAvailable,
   }
}

/* ------------------------------------------------------------------ *
 * Variant sync planning — pure diff between desired state and DB state
 * ------------------------------------------------------------------ */

export interface ExistingVariantForPlan {
   id: string
   /** Sorted option-value keys currently linked to this variant. */
   valueKeys: string[]
   sku: string | null
   price: number | null
   discount: number | null
   stock: number
   image: string | null
   isAvailable: boolean
   /** Order lines referencing this variant (history guard). */
   orderRefCount: number
}

export interface DesiredVariantForPlan {
   /** Null/undefined for a brand-new variant. */
   id?: string | null
   /** One value key per option, aligned with the synced options order. */
   valueKeys: string[]
   sku?: string | null
   price?: number | null
   discount?: number | null
   /** Required: callers resolve missing values before planning. */
   stock: number
   image?: string | null
   /** Required: callers resolve the default (true) before planning. */
   isAvailable: boolean
}

export type VariantPlanErrorCode =
   'SHAPE' | 'DUPLICATE_COMBINATION' | 'LIMIT_EXCEEDED' | 'COMBINATION_LOCKED'

export interface VariantPlan {
   creates: DesiredVariantForPlan[]
   updates: { id: string; variant: DesiredVariantForPlan }[]
   /** Variants safe to delete (no order history references them). */
   deletes: string[]
   /** Variants that must stay but can never be sold again (order history). */
   husks: string[]
   errors: VariantPlanErrorCode[]
}

function signatureOf(keys: readonly string[]): string {
   return [...keys].toSorted((a, b) => a.localeCompare(b)).join('|')
}

interface PlanContext {
   plan: VariantPlan
   existingById: Map<string, ExistingVariantForPlan>
   seenSignatures: Map<string, string>
   keptIds: Set<string>
}

/** Classify ONE desired variant: create, update, or a reported conflict. */
function classifyDesired(
   ctx: PlanContext,
   variant: DesiredVariantForPlan,
   optionCount: number
): void {
   if (variant.valueKeys.length !== optionCount) {
      ctx.plan.errors.push('SHAPE')
      return
   }
   const signature = signatureOf(variant.valueKeys)
   const clash = ctx.seenSignatures.get(signature)
   if (clash !== undefined) {
      ctx.plan.errors.push('DUPLICATE_COMBINATION')
      return
   }
   ctx.seenSignatures.set(signature, variant.id ?? '')

   const current = variant.id ? ctx.existingById.get(variant.id) : undefined
   if (!current) {
      ctx.plan.creates.push(variant)
      return
   }
   ctx.keptIds.add(current.id)

   const combinationChanged = signatureOf(current.valueKeys) !== signature
   if (combinationChanged && current.orderRefCount > 0) {
      /* Historical orders point at this variant; its combination is part of
         the audit trail. Keep the old links, flag the conflict. */
      ctx.plan.errors.push('COMBINATION_LOCKED')
      return
   }
   ctx.plan.updates.push({
      id: current.id,
      variant: combinationChanged
         ? variant
         : { ...variant, valueKeys: current.valueKeys },
   })
}

/**
 * Diff the desired variant list against the current DB state.
 *
 * Rules (from the catalog design):
 * - every variant needs exactly one value per option;
 * - two variants may not share a combination;
 * - the total may not exceed `MAX_VARIANTS_PER_PRODUCT`;
 * - a variant referenced by order history is never deleted and never gets a
 *   new combination — it is either updated in place (same combination) or
 *   turned into an unsellable husk (`COMBINATION_LOCKED` is reported so the
 *   caller can decide).
 */
export function planVariantSync(
   desired: readonly DesiredVariantForPlan[],
   existing: readonly ExistingVariantForPlan[],
   optionCount: number
): VariantPlan {
   const ctx: PlanContext = {
      plan: { creates: [], updates: [], deletes: [], husks: [], errors: [] },
      existingById: new Map(existing.map((row) => [row.id, row])),
      seenSignatures: new Map(),
      keptIds: new Set(),
   }

   if (desired.length > MAX_VARIANTS_PER_PRODUCT) {
      ctx.plan.errors.push('LIMIT_EXCEEDED')
      return ctx.plan
   }

   for (const variant of desired) {
      classifyDesired(ctx, variant, optionCount)
   }

   for (const row of existing) {
      if (ctx.keptIds.has(row.id)) continue
      if (row.orderRefCount > 0) {
         ctx.plan.husks.push(row.id)
      } else {
         ctx.plan.deletes.push(row.id)
      }
   }

   return ctx.plan
}

/* ------------------------------------------------------------------ *
 * Storefront selection — PDP option pickers and value availability
 * ------------------------------------------------------------------ */

/**
 * The slice of a variant the PDP selection logic needs. `values` maps an
 * option (axis) id to the option-value id this variant offers on that axis.
 */
export interface SelectableVariant {
   id: string
   isAvailable: boolean
   stock: number
   values: Readonly<Record<string, string>>
}

/**
 * Resolve the variant matching a (possibly partial) user selection.
 *
 * A variant matches only when the selection covers every axis the variant
 * offers AND each selected value equals the variant's value on that axis —
 * a partially selected combination resolves to `undefined` so the caller can
 * fall back to the product-level aggregate price («از … تومان»).
 */
export function selectVariantForSelection<T extends SelectableVariant>(
   variants: readonly T[],
   selection: VariantSelection
): T | undefined {
   const selectedEntries = Object.entries(selection)
   if (selectedEntries.length === 0) return undefined

   return variants.find((variant) => {
      const offered = Object.entries(variant.values)
      if (offered.length !== selectedEntries.length) return false
      return selectedEntries.every(
         ([optionId, valueId]) => variant.values[optionId] === valueId
      )
   })
}

/**
 * True when `valueId` of `optionId` can still be picked given the current
 * (partial) selection: some variant offers it, that variant is sellable
 * (available and in stock), and it agrees with every OTHER already-selected
 * axis. Used both for the server-rendered initial availability and the
 * client-side cross-filtering after each click.
 */
export function isVariantValueAvailable(
   variants: readonly SelectableVariant[],
   selection: VariantSelection,
   optionId: string,
   valueId: string
): boolean {
   return variants.some(
      (variant) =>
         variant.values[optionId] === valueId &&
         variant.isAvailable &&
         variant.stock > 0 &&
         Object.entries(selection).every(
            ([selectedOptionId, selectedValueId]) =>
               selectedOptionId === optionId ||
               variant.values[selectedOptionId] === selectedValueId
         )
   )
}

/* ------------------------------------------------------------------ *
 * Storefront sale gate — the single "may a shopper buy this?" predicate
 * ------------------------------------------------------------------ */

/**
 * Publication state as the sales paths see it. `prisma/schema.prisma` keeps
 * `status` (editorial lifecycle) and `isAvailable` (the owner's on/off switch)
 * independent on purpose: a DRAFT product can be `isAvailable` because the
 * owner prepared it before publishing, and an ARCHIVED one keeps its flags.
 * Only `PUBLISHED` is buyable, so every cart/checkout path must test BOTH.
 */
export const SELLABLE_PRODUCT_STATUS = 'PUBLISHED' as const

/** The product-level columns every sale gate needs. */
export interface SaleGateProduct {
   status: string
   isAvailable: boolean
}

/**
 * True when a product may enter a cart or an order.
 *
 * Before this existed the cart route tested `isAvailable` alone, so a DRAFT or
 * ARCHIVED product that was still flagged available could be added to the cart
 * and then only failed at checkout — a dead end that also let unpublished
 * catalogue data leak through the cart response. Both flags are now required
 * in one place, and `orders/route.ts` refuses the same products on every
 * re-read so a product archived *after* being added cannot be bought.
 */
export function isProductSellable(product: SaleGateProduct): boolean {
   return product.isAvailable && product.status === SELLABLE_PRODUCT_STATUS
}

/**
 * Build the display title of a variant from its option values, e.g.
 * «مشکی / ۲۵۶GB». Order lines snapshot this string so history survives any
 * later catalog edit.
 */
export function variantTitleOf(
   values: readonly { value: string }[] | null | undefined
): string | null {
   if (!values || values.length === 0) return null
   const title = values
      .map((entry) => entry.value)
      .filter(Boolean)
      .join(' / ')
   return title || null
}
/* ------------------------------------------------------------------ *
 * Wizard variant rows — rebuilding the table from the option axes
 * ------------------------------------------------------------------ */

/** One row of the wizard's variant table (matches the API variant input). */
export interface VariantRowDraft {
   id?: string | null
   /** One value string per option axis, in axis order. */
   values: string[]
   sku?: string | null
   price?: number | null
   discount?: number | null
   stock?: number
   isAvailable?: boolean
   /** Variant-specific gallery image; null/undefined inherits the product's. */
   image?: string | null
}

/**
 * Rebuild the wizard's variant rows from the current option axes.
 *
 * Rows keep their identity by combination signature: a row that already
 * existed for the same combination keeps its id and every override the admin
 * typed (price/discount/stock/sku/availability); brand-new combinations fall
 * back to `defaultStock` and stay available. Combinations that disappeared
 * (an axis value was removed) are dropped — their overrides cannot survive a
 * combination that no longer exists.
 */
function cellValueStrings(
   options: readonly Pick<VariantOptionDraft, 'values'>[],
   cell: VariantCombination
): string[] {
   return cell.valueIndexes.map(
      (valueIndex, axis) => options[axis].values[valueIndex].value
   )
}

export function rebuildVariantRows(
   options: readonly Pick<VariantOptionDraft, 'title' | 'values'>[],
   previous: readonly VariantRowDraft[],
   defaultStock = 0
): VariantRowDraft[] {
   /* Keyed by the value strings, not the index signature: renaming a value
      resets its row (the old string no longer exists) while reordering axes
      keeps every override whose combination still matches. */
   const byValues = new Map(previous.map((row) => [row.values.join('|'), row]))

   return buildCombinations(options).map((cell) => {
      const values = cellValueStrings(options, cell)
      const existing = byValues.get(values.join('|'))
      return existing
         ? { ...existing, values }
         : { values, stock: defaultStock, isAvailable: true }
   })
}

/**
 * Refresh row VALUES without touching overrides, for structure-preserving
 * edits (renaming an axis or a value keeps every cell in the same order).
 *
 * Positional alignment is only sound when the previous rows were aligned to
 * a structure reachable through single-operation edits — the wizard guarantees
 * that by only ever adding/removing one value or axis at a time. When the
 * rows are missing or misaligned it falls back to the signature rebuild.
 */
export function refreshVariantRowValues(
   options: readonly Pick<VariantOptionDraft, 'title' | 'values'>[],
   previous: readonly VariantRowDraft[]
): VariantRowDraft[] {
   const cells = buildCombinations(options)
   const aligned =
      previous.length > 0 &&
      previous.length === cells.length &&
      previous.every(
         (row) => row.values.length === cells[0].valueIndexes.length
      )

   if (!aligned) return rebuildVariantRows(options, previous)

   return previous.map((row, index) => ({
      ...row,
      values: cellValueStrings(options, cells[index]),
   }))
}
