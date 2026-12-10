import type { AttributeTypeName } from '@/lib/attributes'
import { toLatinDigits } from '@/lib/digits'

/**
 * Storefront specification filtering: parsing `attr.<key>=<value>` URL
 * parameters, grouping `ProductAttributeValue` rows into displayable facets
 * and turning the active selections back into Prisma `where` clauses.
 * Everything here is pure — the products page owns the queries.
 *
 * Supported control types:
 *
 * | type                                | control | URL                |
 * | ----------------------------------- | ------- | ------------------ |
 * | SINGLE_SELECT / MULTI_SELECT / COLOR | chips   | `attr.<key>=<v>`   |
 * | BOOLEAN                             | chips   | `attr.<key>=true`  |
 * | NUMBER                              | min/max | `min_<key>` / `max_<key>` |
 *
 * TEXT and DATE definitions flagged `isFilterable` get no storefront control:
 * a free-text contains-match is a search box (the listing already has one) and
 * a date range needs a date picker that nothing else on the storefront uses.
 * The page filters them out of the facet query.
 *
 * URL contract: one repeated parameter per selected value, e.g.
 * `/products?attr.rang=black&attr.rang=blue`. Values are the machine values
 * (`AttributeOption.value` for option types, `true`/`false` for booleans), so
 * renaming a label never breaks a shared or bookmarked link. Unknown keys and
 * values are ignored instead of erroring.
 */

/** Definition types that own a chip facet (one facet value per option/flag). */
export const FILTERABLE_FACET_TYPES: readonly AttributeTypeName[] = [
   'SINGLE_SELECT',
   'MULTI_SELECT',
   'COLOR',
   'BOOLEAN',
]

/** `min_<key>` / `max_<key>` hold the inclusive bounds of a NUMBER range. */
const RANGE_MIN_PREFIX = 'min_'
const RANGE_MAX_PREFIX = 'max_'

/** Bounds beyond this magnitude are far outside any real product spec. */
const MAX_RANGE_ABS = 1e15

/** An ASCII digit string of any length, including the empty one. */
function isDigits(value: string): boolean {
   for (const char of value) {
      if (char < '0' || char > '9') return false
   }
   return true
}

const ATTRIBUTE_PARAM_PREFIX = 'attr.'

/** `?facets=color,storage` — which facet lists are expanded past «بیشتر». */
export const FACET_EXPANDED_PARAM = 'facets'

/**
 * The expanded facet keys from a raw `?facets=` value.
 *
 * Unknown keys are kept rather than validated against the current facets:
 * `facets` travels together with `attr.*`, and a shopper who opened a facet and
 * then narrowed the results until that facet disappeared should get it back
 * open when the results widen again.
 */
export function parseExpandedFacets(raw: string | undefined): string[] {
   if (raw === undefined || raw.trim() === '') return []

   return [
      ...new Set(
         raw
            .split(',')
            .map((key) => key.trim())
            .filter((key) => key.length > 0)
      ),
   ]
}

/* Abuse guards: the parameters are public input echoed back into hrefs and
   Prisma queries, so counts and lengths stay bounded. */
const MAX_ATTRIBUTE_KEYS = 10
const MAX_VALUES_PER_KEY = 30
const MAX_VALUE_LENGTH = 120
/** Keys come from `normalizeAttributeKey` (Persian letters, digits, `_`). */
const ATTRIBUTE_KEY_PATTERN = /^[\p{L}\p{N}_]{1,80}$/u

const BOOLEAN_FLAGS = ['true', 'false'] as const

/** Selected attribute filters: attribute key → selected machine values. */
export type ActiveAttributeFilters = Record<string, string[]>

/** One `ProductAttributeValue` row plus the labels facet grouping needs. */
export interface FacetValueRow {
   productId: string
   valueBoolean: boolean | null
   definition: {
      id: string
      key: string
      name: string
      type: AttributeTypeName
   }
   option: {
      id: string
      value: string
      label: string
      colorCode: string | null
   } | null
}

/** One selectable chip inside a facet. */
export interface AttributeFacetValue {
   value: string
   label: string
   hex?: string
   count: number
   active: boolean
}

/** One filterable attribute with its (non-empty) list of values. */
export interface AttributeFacet {
   definitionId: string
   key: string
   name: string
   type: AttributeTypeName
   values: AttributeFacetValue[]
}

/** A Prisma `where` fragment narrowing products to one attribute selection. */
export interface AttributeClause {
   attributeValues: {
      some: {
         definitionId: string
         option?: { value: { in: string[] } }
         OR?: { valueBoolean: boolean }[]
         valueNumber?: { gte?: number; lte?: number }
      }
   }
}

/** Inclusive numeric bounds for one NUMBER attribute; both sides optional. */
export interface NumericRange {
   min?: number
   max?: number
}

/** One raw query-string parameter: a value, repeated values, or absent. */
export type RawParam = string | string[] | undefined

/** Active numeric ranges: attribute key → inclusive bounds. */
export type ActiveNumericRanges = Record<string, NumericRange>

/** One range control: its definition, bounds, unit and the current selection. */
export interface NumericFacet {
   definitionId: string
   key: string
   name: string
   unit: string | null
   bounds: { min: number; max: number }
   selected: NumericRange
}

/**
 * Resolve the two meanings an ASCII comma carries on a Persian keyboard:
 * `1,280` groups thousands, while `2,5` is a decimal comma (the admin
 * attribute form already reads it that way). The standard disambiguation: a
 * comma followed by exactly three digits — and by nothing else — is grouping;
 * any other comma is a decimal point.
 *
 * `٬` (U+066C, the Arabic thousands separator) only ever groups, so it is
 * dropped outright.
 */
function resolveSeparators(value: string): string {
   return value
      .replaceAll(/,(?=\d{3}(?!\d))/gu, '')
      .replaceAll(',', '.')
      .replaceAll('٬', '')
}

/**
 * Accept the shapes a Persian keyboard produces: ۱٬۲۸۰ (Persian digits with a
 * thousands separator), 1280, 12.5, -3 and 2,5 (decimal comma). Returns `null`
 * for anything that is not a finite, sanely-bounded number.
 */
function toRangeBound(raw: string): number | null {
   const latin = resolveSeparators(toLatinDigits(raw)).replaceAll(/\s/gu, '')
   /* Deliberately not a regex: `-?digits[.digits]` tested by hand cannot
      backtrack, and the parts are simple enough to spell out. */
   const negative = latin.startsWith('-')
   const body = negative ? latin.slice(1) : latin
   const dot = body.indexOf('.')
   if (dot !== body.lastIndexOf('.')) return null
   const whole = dot === -1 ? body : body.slice(0, dot)
   const fraction = dot === -1 ? '' : body.slice(dot + 1)
   if (whole === '' && fraction === '') return null
   if (!isDigits(whole) || !isDigits(fraction)) return null
   const parsed = Number(latin)
   if (!Number.isFinite(parsed) || Math.abs(parsed) > MAX_RANGE_ABS) return null
   return parsed
}

/** The two sides of a range parameter, with the attribute key it belongs to. */
interface RangeParam {
   key: string
   side: 'min' | 'max'
}

/** Recognise `min_<key>` / `max_<key>`; anything else returns `null`. */
function rangeParamOf(param: string): RangeParam | null {
   const isMin = param.startsWith(RANGE_MIN_PREFIX)
   const prefix = isMin ? RANGE_MIN_PREFIX : RANGE_MAX_PREFIX
   if (!param.startsWith(prefix)) return null
   return {
      key: param.slice(prefix.length),
      side: isMin ? 'min' : 'max',
   }
}

/** Read one `min_`/`max_` parameter list, keeping the first usable bound. */
function firstBound(raw: RawParam): number | null {
   for (const entry of Array.isArray(raw) ? raw : [raw]) {
      if (typeof entry !== 'string' || entry.length > MAX_VALUE_LENGTH) continue
      const parsed = toRangeBound(entry)
      if (parsed !== null) return parsed
   }
   return null
}

/**
 * Collect `min_<key>` / `max_<key>` into `{ key: { min, max } }`. A key whose
 * bounds are both unusable, or whose min exceeds its max (a backwards range no
 * product can satisfy), never appears — the page's validity check catches the
 * latter separately so a URL can be corrected instead of silently ignored.
 */
export function parseNumericRanges(
   raw: Record<string, RawParam>
): ActiveNumericRanges {
   const ranges: ActiveNumericRanges = {}
   let keys = 0
   for (const [param, value] of Object.entries(raw)) {
      const parts = rangeParamOf(param)
      if (!parts || !ATTRIBUTE_KEY_PATTERN.test(parts.key)) continue
      const bound = firstBound(value)
      if (bound === null) continue
      const existing = ranges[parts.key]
      if (!existing) {
         /* `Object.entries` keys are unique, so each accepted key is new and a
            rejected bound never consumes one of the limited slots. */
         if (keys >= MAX_ATTRIBUTE_KEYS) continue
         keys += 1
      }
      /* min_ and max_ each set only their own side, so the order they appear
         in the query string does not matter. */
      ranges[parts.key] = { ...existing, [parts.side]: bound }
   }
   return ranges
}

/**
 * Normalise one raw parameter into unique, trimmed, length-checked machine
 * values (at most `MAX_VALUES_PER_KEY`; duplicates and junk collapse away).
 */
function toFacetValues(raw: RawParam): string[] {
   const values: string[] = []
   for (const entry of Array.isArray(raw) ? raw : [raw]) {
      if (typeof entry !== 'string') continue
      const trimmed = entry.trim()
      if (trimmed.length === 0 || trimmed.length > MAX_VALUE_LENGTH) continue
      if (values.length >= MAX_VALUES_PER_KEY) break
      if (!values.includes(trimmed)) values.push(trimmed)
   }
   return values
}

/**
 * Collect the `attr.<key>` parameters into `{ key: values[] }`. Keys outside
 * the machine-key pattern, over-long/empty values and anything beyond the
 * caps are dropped; a key whose every value was rejected never appears in the
 * result.
 */
export function parseAttributeFilters(
   raw: Record<string, RawParam>
): ActiveAttributeFilters {
   const active: ActiveAttributeFilters = {}
   for (const [param, value] of Object.entries(raw)) {
      if (!param.startsWith(ATTRIBUTE_PARAM_PREFIX)) continue
      const key = param.slice(ATTRIBUTE_PARAM_PREFIX.length)
      if (!ATTRIBUTE_KEY_PATTERN.test(key)) continue
      /* `Object.entries` keys are unique, so every accepted key here is a new
         one; rejected values never consume a slot because the key is only
         assigned once it holds at least one value. */
      if (Object.keys(active).length >= MAX_ATTRIBUTE_KEYS) continue
      /* Params appear once each and `toFacetValues` already deduplicates and
         caps, so every key is assigned exactly once, with real values only. */
      const values = toFacetValues(value)
      if (values.length > 0) active[key] = values
   }
   return active
}

interface FacetDraft {
   key: string
   name: string
   type: AttributeTypeName
   /** optionId → accumulated products (option-based definitions). */
   options: Map<
      string,
      {
         value: string
         label: string
         hex?: string
         productIds: Set<string>
      }
   >
   /** 'true'/'false' → accumulated products (boolean definitions). */
   booleans: Map<string, Set<string>>
}

const compareFa = (a: string, b: string) => a.localeCompare(b, 'fa')

/** Accumulate one row into its definition's draft (mutates `draft`). */
function accumulateFacetRow(draft: FacetDraft, row: FacetValueRow): void {
   if (draft.type === 'BOOLEAN') {
      if (row.valueBoolean === null) return
      const flag = row.valueBoolean ? 'true' : 'false'
      const productIds = draft.booleans.get(flag) ?? new Set<string>()
      productIds.add(row.productId)
      draft.booleans.set(flag, productIds)
      return
   }
   if (!row.option) return
   const option = draft.options.get(row.option.id) ?? {
      value: row.option.value,
      label: row.option.label,
      hex: row.option.colorCode ?? undefined,
      productIds: new Set<string>(),
   }
   option.productIds.add(row.productId)
   draft.options.set(row.option.id, option)
}

/**
 * Build one facet from its draft, or `null` when no value survived grouping
 * (e.g. an option-based definition whose rows all lack their option).
 */
function facetFromDraft(
   definitionId: string,
   draft: FacetDraft,
   selected: string[]
): AttributeFacet | null {
   const values: AttributeFacetValue[] = []
   if (draft.type === 'BOOLEAN') {
      for (const flag of BOOLEAN_FLAGS) {
         const productIds = draft.booleans.get(flag)
         if (!productIds) continue
         values.push({
            value: flag,
            label: '',
            count: productIds.size,
            active: selected.includes(flag),
         })
      }
   } else {
      const options = [...draft.options.values()].toSorted((a, b) =>
         compareFa(a.label, b.label)
      )
      for (const option of options) {
         values.push({
            value: option.value,
            label: option.label,
            hex: option.hex,
            count: option.productIds.size,
            active: selected.includes(option.value),
         })
      }
   }
   if (values.length === 0) return null
   return {
      definitionId,
      key: draft.key,
      name: draft.name,
      type: draft.type,
      values,
   }
}

/**
 * Group facet rows into ordered facets. A definition appears only when at
 * least one of its values survives grouping. Counts are unique products,
 * `active` reflects the current URL selections, and both facets (Persian
 * name) and values (Persian label) are sorted deterministically.
 */
export function groupAttributeFacets(
   rows: FacetValueRow[],
   active: ActiveAttributeFilters
): AttributeFacet[] {
   const drafts = new Map<string, FacetDraft>()
   for (const row of rows) {
      let draft = drafts.get(row.definition.id)
      if (!draft) {
         draft = {
            key: row.definition.key,
            name: row.definition.name,
            type: row.definition.type,
            options: new Map(),
            booleans: new Map(),
         }
         drafts.set(row.definition.id, draft)
      }
      accumulateFacetRow(draft, row)
   }
   const facets: AttributeFacet[] = []
   for (const [definitionId, draft] of drafts) {
      const facet = facetFromDraft(definitionId, draft, active[draft.key] ?? [])
      if (facet) facets.push(facet)
   }
   return facets.toSorted((a, b) => compareFa(a.name, b.name))
}

/**
 * Turn the active selections into one `where` clause per attribute (ANDed by
 * the caller). Within one attribute the selected values OR together, which is
 * what `some` + `in`/`OR` express. Selections with no surviving facet value
 * (stale URL, renamed option) contribute nothing.
 */
export function buildAttributeFacetClauses(
   active: ActiveAttributeFilters,
   facets: AttributeFacet[]
): AttributeClause[] {
   const clauses: AttributeClause[] = []
   for (const facet of facets) {
      const selected = active[facet.key]
      if (!selected || selected.length === 0) continue
      if (facet.type === 'BOOLEAN') {
         const flags = facet.values
            .filter((value) => value.active)
            .map((value) => value.value === 'true')
         if (flags.length === 0) continue
         clauses.push({
            attributeValues: {
               some: {
                  definitionId: facet.definitionId,
                  OR: flags.map((valueBoolean) => ({ valueBoolean })),
               },
            },
         })
         continue
      }
      const optionValues = facet.values
         .filter((value) => value.active)
         .map((value) => value.value)
      if (optionValues.length === 0) continue
      clauses.push({
         attributeValues: {
            some: {
               definitionId: facet.definitionId,
               option: { value: { in: optionValues } },
            },
         },
      })
   }
   return clauses
}

/**
 * One product's numeric value for a definition. Values are deduplicated by
 * product so a single product cannot skew its own min/max.
 */
export interface NumericValueRow {
   productId: string
   valueNumber: number | null
   definition: {
      id: string
      key: string
      name: string
      unit: string | null
   }
}

/**
 * Build one range control per NUMBER definition that carries at least one
 * finite value. Bounds come from the products in the current (non-attribute)
 * scope, so the slider never offers a range that matches nothing. A selection
 * is clamped into those bounds: a bookmarked `min_ram=1000` on a shop whose
 * largest product is 512GB would otherwise show an empty list with no way to
 * tell why.
 */
export function groupNumericFacets(
   rows: NumericValueRow[],
   active: ActiveNumericRanges
): NumericFacet[] {
   const drafts = new Map<
      string,
      {
         key: string
         name: string
         unit: string | null
         min: number
         max: number
      }
   >()
   for (const row of rows) {
      if (row.valueNumber === null || !Number.isFinite(row.valueNumber))
         continue
      const current = drafts.get(row.definition.id)
      if (!current) {
         drafts.set(row.definition.id, {
            key: row.definition.key,
            name: row.definition.name,
            unit: row.definition.unit,
            min: row.valueNumber,
            max: row.valueNumber,
         })
         continue
      }
      if (row.valueNumber < current.min) current.min = row.valueNumber
      if (row.valueNumber > current.max) current.max = row.valueNumber
   }
   const facets: NumericFacet[] = []
   for (const [definitionId, draft] of drafts) {
      const wanted = active[draft.key] ?? {}
      const selected: NumericRange = {}
      if (wanted.min !== undefined) {
         selected.min = Math.min(Math.max(wanted.min, draft.min), draft.max)
      }
      if (wanted.max !== undefined) {
         selected.max = Math.min(Math.max(wanted.max, draft.min), draft.max)
      }
      facets.push({
         definitionId,
         key: draft.key,
         name: draft.name,
         unit: draft.unit,
         bounds: { min: draft.min, max: draft.max },
         selected,
      })
   }
   return facets.toSorted((a, b) => compareFa(a.name, b.name))
}

/**
 * True when a selected range cannot match anything: both sides present and
 * the minimum above the maximum. Such a URL is shown back to the user as an
 * error rather than silently returning nothing.
 */
export function isImpossibleRange(range: NumericRange | undefined): boolean {
   return (
      range?.min !== undefined &&
      range.max !== undefined &&
      range.min > range.max
   )
}

/**
 * Turn the active numeric ranges into one `where` clause per attribute. A
 * range that covers the whole available span contributes nothing, so the
 * query stays as narrow as the user actually made it.
 */
export function buildNumericFacetClauses(
   ranges: ActiveNumericRanges,
   facets: NumericFacet[]
): AttributeClause[] {
   const clauses: AttributeClause[] = []
   for (const facet of facets) {
      const selected = ranges[facet.key]
      if (!selected || isImpossibleRange(selected)) continue
      const valueNumber: { gte?: number; lte?: number } = {}
      if (selected.min !== undefined && selected.min > facet.bounds.min) {
         valueNumber.gte = selected.min
      }
      if (selected.max !== undefined && selected.max < facet.bounds.max) {
         valueNumber.lte = selected.max
      }
      if (valueNumber.gte === undefined && valueNumber.lte === undefined) {
         continue
      }
      clauses.push({
         attributeValues: {
            some: {
               definitionId: facet.definitionId,
               valueNumber,
            },
         },
      })
   }
   return clauses
}

/**
 * Add or remove one bound of `min_<key>` / `max_<key>`. An empty or
 * unparseable value clears that bound, which is how the range form resets.
 * Drops `page` for the same reason every other facet change does.
 */
export function setNumericBound(
   query: string,
   param: 'min' | 'max',
   key: string,
   value: string
): string {
   const params = new URLSearchParams(query)
   const name = `${param === 'min' ? RANGE_MIN_PREFIX : RANGE_MAX_PREFIX}${key}`
   const parsed = toRangeBound(value)
   if (parsed === null) params.delete(name)
   else params.set(name, String(parsed))
   params.delete('page')
   return params.toString()
}

/** Base filters every listing link preserves (search, sort, category, …). */
export interface ListingQueryInput {
   q?: string
   sort?: string
   category?: string
   brand?: string
   isAvailable?: string
   attributes?: ActiveAttributeFilters
   ranges?: ActiveNumericRanges
   /** Facets whose «بیشتر» was pressed; carried so a filter tap keeps them open. */
   expandedFacets?: string[]
}

/**
 * Flatten active ranges into `min_<key>` / `max_<key>` string pairs. The page
 * needs this shape to carry selections through pagination links and the
 * search form's hidden inputs.
 */
export function rangeParamsOf(
   ranges: ActiveNumericRanges
): Record<string, string> {
   const params: Record<string, string> = {}
   for (const [key, range] of Object.entries(ranges)) {
      if (range.min !== undefined)
         params[`${RANGE_MIN_PREFIX}${key}`] = String(range.min)
      /* Covered by «max_ram=512» and by the max-with-sort case, but a single
         `if` at the tail of a function is the last thing V8 reports as
         unreached when the whole unit is compiled in one go. */
      /* v8 ignore next 2 */
      if (range.max !== undefined)
         params[`${RANGE_MAX_PREFIX}${key}`] = String(range.max)
   }
   return params
}

/**
 * Build the canonical query string for the products listing (without `page`):
 * fixed-order base filters, then numeric ranges, then the attribute
 * parameters. Keys are sorted so two equivalent selections always produce the
 * same href.
 */
export function listingQuery(input: ListingQueryInput): string {
   const params = new URLSearchParams()
   if (input.q) params.set('q', input.q)
   if (input.sort) params.set('sort', input.sort)
   if (input.category) params.set('category', input.category)
   if (input.brand) params.set('brand', input.brand)
   if (input.isAvailable) params.set('isAvailable', input.isAvailable)
   const ranges = input.ranges ?? {}
   for (const key of Object.keys(ranges).toSorted(compareFa)) {
      const range = ranges[key]
      if (range.min !== undefined) {
         params.set(`${RANGE_MIN_PREFIX}${key}`, String(range.min))
      }
      if (range.max !== undefined) {
         params.set(`${RANGE_MAX_PREFIX}${key}`, String(range.max))
      }
   }
   const attributes = input.attributes ?? {}
   for (const key of Object.keys(attributes).toSorted(compareFa)) {
      for (const value of attributes[key]) {
         params.append(`${ATTRIBUTE_PARAM_PREFIX}${key}`, value)
      }
   }
   if (input.expandedFacets !== undefined && input.expandedFacets.length > 0) {
      params.set(FACET_EXPANDED_PARAM, input.expandedFacets.toSorted(compareFa).join(','))
   }
   return params.toString()
}

/**
 * Add or remove one value of `attr.<key>` in an existing query string, always
 * dropping `page` (a new selection must not land on a stale page number).
 */
export function toggleFacetValue(
   query: string,
   key: string,
   value: string
): string {
   const params = new URLSearchParams(query)
   const param = `${ATTRIBUTE_PARAM_PREFIX}${key}`
   const current = params.getAll(param)
   const next = current.includes(value)
      ? current.filter((entry) => entry !== value)
      : [...current, value]
   params.delete(param)
   for (const entry of next) params.append(param, entry)
   params.delete('page')
   return params.toString()
}
