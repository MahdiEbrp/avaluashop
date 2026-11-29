import { toLatinDigits } from '@/lib/digits'
import { z } from 'zod'

/**
 * Iranian delivery addresses.
 *
 * The fields customers type come from a Persian or Arabic keyboard, so the
 * numbers may be ۰۹۱۲… or ٠٩١٢…, with spaces, dashes, parentheses or a `+98`
 * prefix. Storing whatever was typed means two addresses for the same person
 * never match and a carrier API that expects `09xxxxxxxxx` rejects both. Every
 * address therefore passes through this module, on the client (for immediate
 * feedback) and again on the server (because a request body is not trustworthy).
 */

export const MAX_ADDRESSES_PER_USER = 20

/** `09` + 9 digits — the only shape an Iranian mobile can be delivered to. */
const IRANIAN_MOBILE = /^09\d{9}$/

/** Iranian postal codes are exactly ten digits (e.g. 1234567890). */
const IRANIAN_POSTAL_CODE = /^\d{10}$/

/** Keep Persian/Arabic letters, digits and spaces; drop brackets and dashes. */
const PHONE_NOISE = /[\s\-().\u200C]/g

/**
 * Normalize a mobile number to `09xxxxxxxxx`.
 *
 * Returns an empty string when the input can never be an Iranian mobile, so the
 * caller reports one validation error instead of guessing at intent.
 */
export function normalizeIranianMobile(raw: unknown): string {
   if (typeof raw !== 'string') return ''

   const digits = toLatinDigits(raw).replaceAll(PHONE_NOISE, '')

   /* +98…, 0098… and 98… all mean the same subscriber as 0… */
   let national = digits
   if (national.startsWith('+98')) national = national.slice(3)
   else if (national.startsWith('0098')) national = national.slice(4)
   else if (national.startsWith('98') && national.length === 12) {
      national = national.slice(2)
   }

   if (!national.startsWith('0')) national = `0${national}`

   return IRANIAN_MOBILE.test(national) ? national : ''
}

/** Normalize a postal code to ten ASCII digits; empty string when invalid. */
export function normalizeIranianPostalCode(raw: unknown): string {
   if (typeof raw !== 'string' && typeof raw !== 'number') return ''

   const digits = toLatinDigits(String(raw)).replaceAll(/[\s-]/g, '')

   return IRANIAN_POSTAL_CODE.test(digits) ? digits : ''
}

/**
 * Collapse the whitespace Persian text arrives with (ZWNJ runs, multiple
 * spaces, leading/trailing blanks) without changing the words themselves.
 */
export function normalizePersianText(raw: unknown): string {
   if (typeof raw !== 'string') return ''

   return raw.replaceAll(/\s+/g, ' ').trim()
}

/** Per-field machine codes; the UI maps each to a Persian message. */
export const ADDRESS_FIELD_ERRORS = {
   city: 'INVALID_CITY',
   address: 'INVALID_ADDRESS_LINE',
   phone: 'INVALID_IRANIAN_MOBILE',
   postalCode: 'INVALID_IRANIAN_POSTAL_CODE',
} as const

/**
 * Bound the raw input before anything else touches it (a body is untrusted and
 * could be megabytes), then normalize once in a single transform. Doing the
 * normalization inside `z.preprocess` per field loses the field paths that the
 * API needs to report which input was wrong.
 */
const rawAddressSchema = z.object({
   city: z.string().max(200),
   address: z.string().max(800),
   phone: z.string().max(32),
   postalCode: z.string().max(32),
})

/**
 * The single address schema used by `POST /api/addresses` and `PATCH
 * /api/addresses/[addressId]`.
 *
 * `country` is not accepted here: it is always Iran (`IRI`), and a request body
 * must not be able to change it.
 */
export const addressInputSchema = rawAddressSchema
   .transform((raw) => ({
      city: normalizePersianText(raw.city),
      address: normalizePersianText(raw.address),
      phone: normalizeIranianMobile(raw.phone),
      postalCode: normalizeIranianPostalCode(raw.postalCode),
   }))
   .superRefine((value, ctx) => {
      if (value.city.length === 0 || value.city.length > 80) {
         ctx.addIssue({
            code: 'custom',
            path: ['city'],
            message: ADDRESS_FIELD_ERRORS.city,
         })
      }
      /* Landmarks and street names need room; two characters is never an address. */
      if (value.address.length < 5) {
         ctx.addIssue({
            code: 'custom',
            path: ['address'],
            message: ADDRESS_FIELD_ERRORS.address,
         })
      }
      if (value.phone === '') {
         ctx.addIssue({
            code: 'custom',
            path: ['phone'],
            message: ADDRESS_FIELD_ERRORS.phone,
         })
      }
      if (value.postalCode === '') {
         ctx.addIssue({
            code: 'custom',
            path: ['postalCode'],
            message: ADDRESS_FIELD_ERRORS.postalCode,
         })
      }
   })

export type AddressInput = z.output<typeof addressInputSchema>

/** One rejected field, in the shape both `/api/addresses` routes return. */
export interface AddressFieldIssue {
   field: string
   message: string
}

/**
 * Turn a Zod issue list into the `fields` array the client renders.
 *
 * `path` is always populated for the issues `addressInputSchema` raises, so the
 * `?? ''` only matters if the schema grows a root-level issue later; keeping the
 * fallback here means neither route has to think about it.
 */
export function addressFieldIssues(
   issues: readonly { path: readonly PropertyKey[]; message: string }[]
): AddressFieldIssue[] {
   return issues.map((issue) => ({
      field: String(issue.path[0] ?? ''),
      message: issue.message,
   }))
}
