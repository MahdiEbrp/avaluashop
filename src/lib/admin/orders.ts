import type { Prisma } from '@/generated/prisma/client'
import { toLatinDigits } from '@/lib/digits'

/**
 * Shared query contract for the admin orders list — used by the RSC page
 * (`/admin/orders`) and the JSON API (`/api/admin/orders`) so both honour the
 * same URL params and produce the same Prisma `where`/`orderBy`.
 *
 * Supported params (all optional):
 *   userId      exact id (deep links from the users admin)
 *   q           user name, contains, case-insensitive
 *   number      exact order number — Persian (۱۲۳) / Arabic-Indic (١٢٣) digits accepted
 *   isPaid      'true' | 'false'
 *   brand       product brand title, contains, case-insensitive (deep link)
 *   category    product category title, contains, case-insensitive (deep link)
 *   minPayable  payable ≥ value (any finite number)
 *   maxPayable  payable ≤ value (any finite number)
 *   from        createdAt ≥ start of day, YYYY-MM-DD
 *   to          createdAt ≤ end of day, YYYY-MM-DD
 *   sort        'newest' (default) | 'highest_payable' | 'lowest_payable'
 *   page        1-based page number (non-numeric / <1 → 1)
 */

export const ORDERS_PAGE_SIZE = 12

export interface OrdersSearchParams {
   userId?: string
   sort?: string
   isPaid?: string
   brand?: string
   category?: string
   page?: string
   minPayable?: string
   maxPayable?: string
   q?: string
   number?: string
   from?: string
   to?: string
}

export interface OrdersQuery {
   userId?: string
   q?: string
   number?: number
   isPaid?: boolean
   brand?: string
   category?: string
   minPayable?: number
   maxPayable?: number
   from?: Date
   to?: Date
   sort: 'newest' | 'highest_payable' | 'lowest_payable'
   page: number
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function trim(value: string | undefined): string | undefined {
   const trimmed = value?.trim()

   return trimmed ? trimmed.slice(0, 100) : undefined
}

function finiteNumber(value: string | undefined): number | undefined {
   if (!value) return undefined
   const parsed = Number(toLatinDigits(value.trim()))

   return Number.isFinite(parsed) ? parsed : undefined
}

/** Order numbers are Int — only non-negative base-10 integers survive. */
function orderNumber(value: string | undefined): number | undefined {
   const raw = value ? toLatinDigits(value.trim()) : ''
   if (!/^\d+$/.test(raw)) return undefined
   const parsed = Number.parseInt(raw, 10)

   return Number.isSafeInteger(parsed) ? parsed : undefined
}

/* Iran is fixed at UTC+03:30 (no DST since 2022), so calendar-day bounds the
   admin picks in Tehran map 1:1 onto UTC instants. */
const TEHRAN_START = 'T00:00:00.000+03:30'
const TEHRAN_END = 'T23:59:59.999+03:30'

function isoDate(value: string | undefined, endOfDay: boolean): Date | undefined {
   if (!value || !ISO_DATE.test(value)) return undefined
   const parsed = new Date(`${value}${endOfDay ? TEHRAN_END : TEHRAN_START}`)

   return Number.isNaN(parsed.getTime()) ? undefined : parsed
}

function paidFlag(value: string | undefined): boolean | undefined {
   if (value === 'true') return true
   if (value === 'false') return false

   return undefined
}

export function parseOrdersQuery(params: OrdersSearchParams): OrdersQuery {
   const isPaid = paidFlag(params.isPaid)
   const sort =
      params.sort === 'highest_payable' || params.sort === 'lowest_payable'
         ? params.sort
         : 'newest'
   const requestedPage = Number.parseInt(params.page ?? '1', 10)
   const fromInput = isoDate(params.from, false)
   const toInput = isoDate(params.to, true)
   /* A reversed range (from after to) is swapped instead of matching nothing. */
   const swapped = Boolean(
      fromInput &&
         toInput &&
         fromInput.getTime() > toInput.getTime()
   )
   const from = swapped ? isoDate(params.to, false) : fromInput
   const to = swapped ? isoDate(params.from, true) : toInput

   return {
      userId: trim(params.userId),
      q: trim(params.q),
      number: orderNumber(params.number),
      isPaid,
      brand: trim(params.brand),
      category: trim(params.category),
      minPayable: finiteNumber(params.minPayable),
      maxPayable: finiteNumber(params.maxPayable),
      from,
      to,
      sort,
      page: Number.isFinite(requestedPage) && requestedPage >= 1 ? requestedPage : 1,
   }
}

export function getOrderBy(sort: OrdersQuery['sort']): Prisma.OrderOrderByWithRelationInput {
   if (sort === 'highest_payable') return { payable: 'desc' }
   if (sort === 'lowest_payable') return { payable: 'asc' }

   return { createdAt: 'desc' }
}

function buildPayableFilter(query: OrdersQuery): Prisma.FloatFilter | undefined {
   const hasMin = query.minPayable !== undefined
   const hasMax = query.maxPayable !== undefined
   if (!hasMin && !hasMax) return undefined

   return {
      ...(hasMin ? { gte: query.minPayable } : {}),
      ...(hasMax ? { lte: query.maxPayable } : {}),
   }
}

export function buildOrderWhere(query: OrdersQuery): Prisma.OrderWhereInput {
   const where: Prisma.OrderWhereInput = {}
   if (query.userId) where.userId = query.userId
   if (query.q) {
      where.user = { name: { contains: query.q, mode: 'insensitive' } }
   }
   if (query.number !== undefined) where.number = query.number
   if (query.isPaid !== undefined) where.isPaid = query.isPaid
   const payable = buildPayableFilter(query)
   if (payable) where.payable = payable

   if (query.from || query.to) {
      where.createdAt = {
         ...(query.from ? { gte: query.from } : {}),
         ...(query.to ? { lte: query.to } : {}),
      }
   }

   if (query.brand || query.category) {
      where.orderItems = {
         some: {
            product: {
               ...(query.brand
                  ? {
                       brand: {
                          title: {
                             contains: query.brand,
                             mode: 'insensitive',
                          },
                       },
                    }
                  : {}),
               ...(query.category
                  ? {
                       categories: {
                          some: {
                             title: {
                                contains: query.category,
                                mode: 'insensitive',
                             },
                          },
                       },
                    }
                  : {}),
            },
         },
      }
   }

   return where
}

export const hasActiveOrderFilters = (query: OrdersQuery): boolean =>
   Boolean(
      query.userId ||
         query.q ||
         query.number !== undefined ||
         query.isPaid !== undefined ||
         query.brand ||
         query.category ||
         query.minPayable !== undefined ||
         query.maxPayable !== undefined ||
         query.from ||
         query.to
   )

/** Raw-params page URL helper shared by the page footer links. */
export function buildOrdersPageUrl(params: OrdersSearchParams, page: number) {
   const query = new URLSearchParams()
   for (const [key, value] of Object.entries({ ...params, page: String(page) })) {
      if (value) query.set(key, value)
   }

   return `/admin/orders?${query.toString()}`
}
