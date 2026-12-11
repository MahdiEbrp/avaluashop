/**
 * "At least one way to reach them."
 *
 * This is the bug the checklist called out: a customer who gives only a mobile
 * number could not be saved. The form required all three fields, and the PATCH
 * route required an email — so the common case at this store, a phone-only
 * customer who signs in by OTP, was rejected twice over.
 *
 * The rule now lives in one object that the form and the route both import.
 * These tests are about the three cases that were previously impossible or
 * wrong: phone only, email only, and neither.
 */
import { contactSchema } from '@/lib/admin/user-contact'

const parse = (input: Record<string, unknown>) =>
   contactSchema.safeParse(input)

describe('contactSchema', () => {
   it('accepts a customer with only a mobile number', () => {
      /* The case that was unsaveable. */
      const result = parse({ phone: '09121234567' })

      expect(result.success).toBe(true)
      expect(result.data).toEqual({ phone: '09121234567' })
   })

   it('accepts a customer with only an email', () => {
      const result = parse({ email: 'a@example.com' })

      expect(result.success).toBe(true)
   })

   it('rejects a customer with neither, and says which field to fill', () => {
      const result = parse({ name: 'بی‌تماس' })

      expect(result.success).toBe(false)
      /* Attached to `email` so a form can show it under a field. */
      expect(result.error?.issues).toEqual(
         expect.arrayContaining([
            expect.objectContaining({
               path: ['email'],
               message: expect.stringContaining('ایمیل یا شمارهٔ موبایل'),
            }),
         ])
      )
   })

   it('treats a blank string as "not provided", not as an empty value', () => {
      /* An untouched input submits `''`, and `''` must not count as a filled
         field nor fail as a malformed one. */
      const result = parse({ email: '', phone: '09121234567' })

      expect(result.success).toBe(true)
      expect(result.data?.email).toBeUndefined()
   })

   it('normalises Persian digits and the +98 prefix', () => {
      /* Operators paste numbers from a spreadsheet. Both of these are the same
         mobile, and the database should hold one spelling of it. */
      expect(parse({ phone: '۰۹۱۲۱۲۳۴۵۶۷' }).data?.phone).toBe('09121234567')
      expect(parse({ phone: '+989121234567' }).data?.phone).toBe('09121234567')
   })

   it('rejects a number that is not a mobile', () => {
      const result = parse({ phone: '0212345678' })

      expect(result.success).toBe(false)
   })

   it('rejects a malformed email even when a phone is present', () => {
      /* "At least one" relaxes the *requirement*, not the *format*. */
      const result = parse({ email: 'not-an-email', phone: '09121234567' })

      expect(result.success).toBe(false)
   })

   it('leaves the name out of its own validation', () => {
      /* Name is the form's business; it is not a contact channel, and a
         customer imported by phone may not have one yet. */
      expect(parse({ phone: '09121234567', name: 'سارا' }).success).toBe(true)
   })
})

describe('normalisation happens on the server, not only in the form', () => {
   /* `POST /api/admin/users` parses with `contactSchema`, so a client that
      skips the form — a script, a future mobile app — still gets a canonical
      number in the row. These two cases are the ones an operator produces by
      pasting from a spreadsheet. */
   it('turns Arabic-Indic digits into Latin', () => {
      expect(parse({ phone: '٠٩١٢١٢٣٤٥٦٧' }).data?.phone).toBe('09121234567')
   })

   it('accepts a number with spaces and dashes', () => {
      expect(parse({ phone: '0912 123 4567' }).success).toBe(true)
   })
})
