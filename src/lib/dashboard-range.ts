/**
 * Pure date-range logic for the admin dashboard («امروز / ۷ روز / ۳۰ روز /
 * بازه دلخواه»). All bucketing happens in local time; the URL speaks ISO
 * Gregorian (`yyyy-MM-dd`) while the calendar UI and labels speak Jalali.
 */
import {
   addDays,
   addHours,
   differenceInCalendarDays,
   differenceInHours,
   eachDayOfInterval,
   eachHourOfInterval,
   format,
   startOfDay,
} from 'date-fns-jalali'
import { faIR } from 'date-fns-jalali/locale'
import { format as formatGregorian } from 'date-fns'

export type RangeKey = 'today' | '7d' | '30d' | 'custom'
export type BucketKind = 'hour' | 'day'

export interface DashboardBucket {
   start: Date
   end: Date
   label: string
}

export interface DashboardRange {
   key: RangeKey
   /** Inclusive window start. */
   from: Date
   /** Exclusive window end. */
   to: Date
   /** Same-length window immediately preceding `from`. */
   previousFrom: Date
   previousTo: Date
   bucketKind: BucketKind
   buckets: DashboardBucket[]
}

export interface RangeSearchParams {
   range?: string
   from?: string
   to?: string
}

/** Custom ranges are clamped so one pathological URL cannot build a 10-year chart. */
export const MAX_CUSTOM_DAYS = 92

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as const

export const toFaDigits = (value: string | number): string =>
   String(value).replaceAll(/\d/g, (digit) => FA_DIGITS[Number(digit)])

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Strict Gregorian `yyyy-MM-dd` parser (local midnight); rejects rollovers. */
export const parseIsoDate = (value?: string): Date | null => {
   if (!value) return null
   const match = ISO_DATE.exec(value)
   if (!match) return null
   const year = Number(match[1])
   const month = Number(match[2])
   const day = Number(match[3])
   const date = new Date(year, month - 1, day)
   if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
   ) {
      return null
   }
   return startOfDay(date)
}

/** Index of `date` inside the bucket list; pass `base` for the previous window. */
export const bucketIndexFor = (
   range: DashboardRange,
   date: Date,
   base?: Date
): number => {
   const origin = base ?? range.from
   if (range.bucketKind === 'hour') return differenceInHours(date, origin)
   return differenceInCalendarDays(date, origin)
}

const buildBuckets = (
   from: Date,
   to: Date,
   kind: BucketKind
): DashboardBucket[] => {
   if (kind === 'hour') {
      return eachHourOfInterval({ start: from, end: addHours(to, -1) }).map(
         (hour) => ({
            start: hour,
            end: addHours(hour, 1),
            label: `${toFaDigits(format(hour, 'HH'))}:۰۰`,
         })
      )
   }
   return eachDayOfInterval({ start: from, end: addDays(to, -1) }).map((day) => ({
      start: day,
      end: addDays(day, 1),
      label: toFaDigits(format(day, 'd MMMM', { locale: faIR })),
   }))
}

const makeRange = (
   key: RangeKey,
   from: Date,
   to: Date,
   bucketKind: BucketKind
): DashboardRange => {
   const spanDays = differenceInCalendarDays(to, from)
   return {
      key,
      from,
      to,
      previousFrom: addDays(from, -spanDays),
      previousTo: from,
      bucketKind,
      buckets: buildBuckets(from, to, bucketKind),
   }
}

export const resolveDashboardRange = (
   search?: RangeSearchParams,
   now: Date = new Date()
): DashboardRange => {
   const today = startOfDay(now)
   const key: RangeKey =
      search?.range === 'today' ||
      search?.range === '7d' ||
      search?.range === '30d' ||
      search?.range === 'custom'
         ? search.range
         : '30d'

   if (key === 'today') {
      return makeRange('today', today, addDays(today, 1), 'hour')
   }

   if (key === '7d' || key === '30d') {
      const days = key === '7d' ? 7 : 30
      return makeRange(key, addDays(today, -(days - 1)), addDays(today, 1), 'day')
   }

   const from = parseIsoDate(search?.from)
   const toDate = parseIsoDate(search?.to)
   if (!from || !toDate || from >= toDate || toDate > today) {
      /* Unset/invalid/future custom windows fall back to the safest default. */
      return makeRange('30d', addDays(today, -29), addDays(today, 1), 'day')
   }
   const to = addDays(toDate, 1)
   const span = differenceInCalendarDays(to, from)
   const clampedFrom =
      span > MAX_CUSTOM_DAYS ? addDays(to, -MAX_CUSTOM_DAYS) : from
   return makeRange('custom', clampedFrom, to, 'day')
}

/** `yyyy-MM-dd` in local time (Gregorian) — the URL contract for custom ranges. */
export const toIsoDate = (date: Date): string =>
   formatGregorian(date, 'yyyy-MM-dd')

/** «۱۰ آبان» — compact Jalali day-month label (used for the custom-range button). */
export const shortJalaliLabel = (date: Date): string =>
   toFaDigits(format(date, 'd MMMM', { locale: faIR }))

/** «چهارشنبه ۱۱ آذر» — the greeting line for the page header. */
export const greetingDateLabel = (now: Date = new Date()): string =>
   toFaDigits(format(now, 'EEEE d MMMM', { locale: faIR }))
