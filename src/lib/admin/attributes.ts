import type { Prisma } from '@/generated/prisma/client'

/**
 * Shared query contract for the admin attributes list (`/admin/attributes`).
 *
 * Supported params (all optional):
 *   q       name or key contains, case-insensitive
 *   type    one of `AttributeType`
 *   group   an `AttributeGroup.id`, or `none` for attributes in no group
 *   status  'active' | 'archived' | 'required'
 *   sort    'order' (default) | 'name' | 'usage'
 *   page    1-based page number (non-numeric / <1 → 1)
 */

export const ATTRIBUTES_PAGE_SIZE = 15

export interface AttributesSearchParams {
   q?: string
   type?: string
   group?: string
   status?: string
   sort?: string
   page?: string
}

export type AttributeStatusFilter = 'all' | 'active' | 'archived' | 'required'
export type AttributeSort = 'order' | 'name' | 'usage'

export interface AttributesQuery {
   q?: string
   type?: string
   /** A real group id, or the sentinel `none`. */
   group?: string
   status: AttributeStatusFilter
   sort: AttributeSort
   page: number
}

export const ATTRIBUTE_STATUSES: readonly AttributeStatusFilter[] = [
   'all',
   'active',
   'archived',
   'required',
]

export const ATTRIBUTE_SORTS: readonly AttributeSort[] = [
   'order',
   'name',
   'usage',
]

/** Stands in for «no group» in the query string; a bare empty value is lost. */
export const NO_GROUP = 'none'

const SORTS = new Set<string>(ATTRIBUTE_SORTS)
const STATUSES = new Set<string>(ATTRIBUTE_STATUSES)

function trim(value: string | undefined): string | undefined {
   const trimmed = value?.trim()

   return trimmed ? trimmed.slice(0, 100) : undefined
}

function parsePage(raw: string | undefined): number {
   const page = Number.parseInt(raw ?? '', 10)

   return Number.isFinite(page) && page > 0 ? page : 1
}

/**
 * Turn the raw query string into a typed query.
 *
 * Unknown values fall back to the default rather than erroring: a stale
 * bookmark should open the list, not a 400.
 */
export function parseAttributesQuery(
   params: AttributesSearchParams,
   validTypes: readonly string[]
): AttributesQuery {
   const status = params.status?.trim() ?? ''
   const sort = params.sort?.trim() ?? ''
   const type = params.type?.trim() ?? ''
   const group = params.group?.trim() ?? ''

   return {
      q: trim(params.q),
      type: validTypes.includes(type) ? type : undefined,
      group: group === NO_GROUP || group ? group : undefined,
      status: STATUSES.has(status) ? (status as AttributeStatusFilter) : 'all',
      sort: SORTS.has(sort) ? (sort as AttributeSort) : 'order',
      page: parsePage(params.page),
   }
}

/**
 * Build the Prisma `where` for the list.
 *
 * The archive filter is `isActive`, not deletion: an attribute with stored
 * values is retired rather than removed, so «بایگانی» is the only way to see
 * what the catalogue still references.
 */
export function buildAttributeWhere(
   query: AttributesQuery
): Prisma.AttributeDefinitionWhereInput {
   const where: Prisma.AttributeDefinitionWhereInput = {}

   if (query.q) {
      /* `mode: 'insensitive'` matters for the Latin key next to Persian
         names; Persian itself has no case. */
      where.OR = [
         { name: { contains: query.q, mode: 'insensitive' } },
         { key: { contains: query.q, mode: 'insensitive' } },
      ]
   }

   if (query.type) where.type = query.type as never

   if (query.group === NO_GROUP) {
      where.groupId = null
   } else if (query.group) {
      where.groupId = query.group
   }

   if (query.status === 'active') where.isActive = true
   if (query.status === 'archived') where.isActive = false
   if (query.status === 'required') where.isRequired = true

   return where
}

export function getAttributeOrderBy(
   sort: AttributeSort
): Prisma.AttributeDefinitionOrderByWithRelationInput[] {
   switch (sort) {
      case 'name': {
         return [{ name: 'asc' }]
      }
      case 'usage': {
         /* Most-used first; the tie-break keeps paging stable. */
         return [{ values: { _count: 'desc' } }, { name: 'asc' }]
      }
      case 'order': {
         /* `sortOrder` is on the group, so within the list the stable order is
            the group's, then the attribute's own name. */
         return [{ groupId: 'asc' }, { name: 'asc' }]
      }
      default: {
         return [{ groupId: 'asc' }, { name: 'asc' }]
      }
   }
}

export function hasActiveAttributeFilters(query: AttributesQuery): boolean {
   return Boolean(
      query.q ||
         query.type ||
         query.group ||
         query.status !== 'all' ||
         query.sort !== 'order'
   )
}

/** Current filters as a query string, for paging links. */
export function buildAttributesPageUrl(
   query: AttributesQuery,
   overrides: Partial<AttributesQuery> = {}
): string {
   const merged = { ...query, ...overrides }
   const params = new URLSearchParams()

   if (merged.q) params.set('q', merged.q)
   if (merged.type) params.set('type', merged.type)
   if (merged.group) params.set('group', merged.group)
   if (merged.status && merged.status !== 'all') {
      params.set('status', merged.status)
   }
   if (merged.sort && merged.sort !== 'order') params.set('sort', merged.sort)
   if (merged.page && merged.page > 1) params.set('page', String(merged.page))

   const search = params.toString()

   return search ? `/admin/attributes?${search}` : '/admin/attributes'
}

/**
 * Why a type change is refused once values exist.
 *
 * Stored values are typed columns — `valueNumber`, `valueText`, … — so a
 * TEXT attribute that becomes NUMBER leaves its rows in a column the new type
 * never reads. Retiring and re-creating is honest; silently reinterpreting
 * data is not. Returns the amount that blocks the change, or `0`.
 */
export function typeChangeBlocker(
   currentType: string,
   nextType: string,
   storedValueCount: number
): number {
   if (currentType === nextType) return 0

   return Math.max(storedValueCount, 0)
}

/** Types that own a fixed list of options, and therefore need the option editor. */
const OPTION_TYPES = new Set(['SINGLE_SELECT', 'MULTI_SELECT', 'COLOR'])

export function hasOptions(type: string): boolean {
   return OPTION_TYPES.has(type)
}

/** Types whose options may carry a colour. */
export function supportsOptionColor(type: string): boolean {
   return type === 'COLOR'
}

/**
 * Which value column a type stores its data in.
 *
 * The option editor and the product wizard both need this to know whether a
 * stored value is a reference to an option or a literal.
 */
export function valueColumnFor(type: string): string {
   switch (type) {
      case 'NUMBER': {
         return 'valueNumber'
      }
      case 'BOOLEAN': {
         return 'valueBoolean'
      }
      case 'DATE': {
         return 'valueDate'
      }
      case 'SINGLE_SELECT':
      case 'MULTI_SELECT':
      case 'COLOR': {
         return 'optionId'
      }
      default: {
         return 'valueText'
      }
   }
}
