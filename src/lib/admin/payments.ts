import type { Prisma } from '@/generated/prisma/client'
import { toLatinDigits } from '@/lib/digits'

/**
 * Shared query contract for the admin payments list — used by the RSC page
 * (`/admin/payments`).
 *
 * Supported params (all optional):
 *   q           user name, contains, case-insensitive
 *   number      exact payment number — Persian (۱۲۳) / Arabic-Indic (١٢٣) digits accepted
 *   status      'Processing' | 'Paid' | 'Failed' | 'Denied'
 *   minAmount   payable ≥ value (any finite number)
 *   maxAmount   payable ≤ value (any finite number)
 *   from        createdAt ≥ start of day, YYYY-MM-DD
 *   to          createdAt ≤ end of day, YYYY-MM-DD
 *   sort        'newest' (default) | 'highest_payable' | 'lowest_payable'
 *   page        1-based page number (non-numeric / <1 → 1)
 */

export const PAYMENTS_PAGE_SIZE = 12

export interface PaymentsSearchParams {
   q?: string
   number?: string
   status?: string
   minAmount?: string
   maxAmount?: string
   from?: string
   to?: string
   sort?: string
   page?: string
}

export type PaymentStatusFilter = 'Processing' | 'Paid' | 'Failed' | 'Denied'

export interface PaymentsQuery {
   q?: string
   number?: number
   status?: PaymentStatusFilter
   minAmount?: number
   maxAmount?: number
   from?: Date
   to?: Date
   sort: 'newest' | 'highest_payable' | 'lowest_payable'
   page: number
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const STATUSES = new Set<PaymentStatusFilter>([
   'Processing',
   'Paid',
   'Failed',
   'Denied',
])

function trim(value: string | undefined): string | undefined {
   const trimmed = value?.trim()

   return trimmed ? trimmed.slice(0, 100) : undefined
}

function finiteNumber(value: string | undefined): number | undefined {
   if (!value) return undefined
   const parsed = Number(toLatinDigits(value.trim()))

   return Number.isFinite(parsed) ? parsed : undefined
}

/** Payment numbers are Int — only non-negative base-10 integers survive. */
function paymentNumber(value: string | undefined): number | undefined {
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

function statusFilter(value: string | undefined): PaymentStatusFilter | undefined {
   if (value && STATUSES.has(value as PaymentStatusFilter)) {
      return value as PaymentStatusFilter
   }

   return undefined
}

export function parsePaymentsQuery(
   params: PaymentsSearchParams
): PaymentsQuery {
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
      q: trim(params.q),
      number: paymentNumber(params.number),
      status: statusFilter(params.status),
      minAmount: finiteNumber(params.minAmount),
      maxAmount: finiteNumber(params.maxAmount),
      from,
      to,
      sort,
      page: Number.isFinite(requestedPage) && requestedPage >= 1 ? requestedPage : 1,
   }
}

export function getPaymentBy(
   sort: PaymentsQuery['sort']
): Prisma.PaymentOrderByWithRelationInput {
   if (sort === 'highest_payable') return { payable: 'desc' }
   if (sort === 'lowest_payable') return { payable: 'asc' }

   return { createdAt: 'desc' }
}

function buildPayableFilter(query: PaymentsQuery): Prisma.IntFilter | undefined {
   const hasMin = query.minAmount !== undefined
   const hasMax = query.maxAmount !== undefined
   if (!hasMin && !hasMax) return undefined

   return {
      ...(hasMin ? { gte: query.minAmount } : {}),
      ...(hasMax ? { lte: query.maxAmount } : {}),
   }
}

export function buildPaymentWhere(query: PaymentsQuery): Prisma.PaymentWhereInput {
   const where: Prisma.PaymentWhereInput = {}
   if (query.q) {
      where.user = { name: { contains: query.q, mode: 'insensitive' } }
   }
   if (query.number !== undefined) where.number = query.number
   if (query.status) where.status = query.status
   const payable = buildPayableFilter(query)
   if (payable) where.payable = payable

   if (query.from || query.to) {
      where.createdAt = {
         ...(query.from ? { gte: query.from } : {}),
         ...(query.to ? { lte: query.to } : {}),
      }
   }

   return where
}

export const hasActivePaymentFilters = (query: PaymentsQuery): boolean =>
   Boolean(
      query.q ||
         query.number !== undefined ||
         query.status ||
         query.minAmount !== undefined ||
         query.maxAmount !== undefined ||
         query.from ||
         query.to
   )

/** Raw-params page URL helper shared by the page footer links. */
export function buildPaymentsPageUrl(params: PaymentsSearchParams, page: number) {
   const query = new URLSearchParams()
   for (const [key, value] of Object.entries({ ...params, page: String(page) })) {
      if (value) query.set(key, value)
   }

   return `/admin/payments?${query.toString()}`
}
