import type { AttributeTypeName } from '@/lib/attributes'

/**
 * Storefront specification filtering: parsing `attr.<key>=<value>` URL
 * parameters, grouping `ProductAttributeValue` rows into displayable facets
 * and turning the active selections back into Prisma `where` clauses.
 * Everything here is pure — the products page owns the queries.
 *
 * v1 scope: option-based attributes (SINGLE_SELECT / MULTI_SELECT / COLOR)
 * and BOOLEAN. TEXT / NUMBER / DATE definitions flagged `isFilterable` get no
 * storefront control yet; the page filters them out of the facet query.
 *
 * URL contract: one repeated parameter per selected value, e.g.
 * `/products?attr.rang=black&attr.rang=blue`. Values are the machine values
 * (`AttributeOption.value` for option types, `true`/`false` for booleans), so
 * renaming a label never breaks a shared or bookmarked link. Unknown keys and
 * values are ignored instead of erroring.
 */

/** Definition types that get a storefront facet control in v1. */
export const FILTERABLE_FACET_TYPES: readonly AttributeTypeName[] = [
   'SINGLE_SELECT',
   'MULTI_SELECT',
   'COLOR',
   'BOOLEAN',
]

const ATTRIBUTE_PARAM_PREFIX = 'attr.'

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
      }
   }
}

/**
 * Normalise one raw parameter into unique, trimmed, length-checked machine
 * values (at most `MAX_VALUES_PER_KEY`; duplicates and junk collapse away).
 */
function toFacetValues(raw: string | string[] | undefined): string[] {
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
   raw: Record<string, string | string[] | undefined>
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
      const facet = facetFromDraft(
         definitionId,
         draft,
         active[draft.key] ?? []
      )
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

/** Base filters every listing link preserves (search, sort, category, …). */
export interface ListingQueryInput {
   q?: string
   sort?: string
   category?: string
   brand?: string
   isAvailable?: string
   attributes?: ActiveAttributeFilters
}

/**
 * Build the canonical query string for the products listing (without `page`):
 * fixed-order base filters followed by the attribute parameters, keys sorted
 * so two equivalent selections always produce the same href.
 */
export function listingQuery(input: ListingQueryInput): string {
   const params = new URLSearchParams()
   if (input.q) params.set('q', input.q)
   if (input.sort) params.set('sort', input.sort)
   if (input.category) params.set('category', input.category)
   if (input.brand) params.set('brand', input.brand)
   if (input.isAvailable) params.set('isAvailable', input.isAvailable)
   const attributes = input.attributes ?? {}
   for (const key of Object.keys(attributes).toSorted(compareFa)) {
      for (const value of attributes[key]) {
         params.append(`${ATTRIBUTE_PARAM_PREFIX}${key}`, value)
      }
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
