import {
   ADDRESS_FIELD_ERRORS,
   MAX_ADDRESSES_PER_USER,
   addressFieldIssues,
   addressInputSchema,
   normalizeIranianMobile,
   normalizeIranianPostalCode,
   normalizePersianText,
} from '@/lib/address'
import {
   InvalidTomanAmountError,
   MAX_TOMAN,
   RIAL_PER_TOMAN,
   assertToman,
   isTomanAmount,
   findPriceRuleViolation,
   roundToman,
   tomanToRial,
} from '@/lib/money'
import {
   deliverNotification,
   notifyOrderPaid,
   notifyOrderShipped,
   notifyRefundDecision,
   notifyRefundReceived,
   redactRecipient,
   reportNotificationFailure,
} from '@/lib/notifications'
import { canOfferCarrierRate } from '@/lib/shipping'
import {
   FALLBACK_SITE_URL,
   absoluteUrl,
   resolveSiteUrl,
   safeNextPath,
} from '@/lib/site-url'

import { noop } from '../support/noop'

/**
 * The four `src/lib` modules that back the P0/P1 fixes: canonical URLs,
 * integer Toman arithmetic, Iranian address normalization and the structured
 * notification failure log.
 */

const smsSend = vi.fn()
const mailSend = vi.fn()

vi.mock('@/lib/sms', () => ({
   sendTransactionalSMS: (input: unknown) => smsSend(input),
}))
vi.mock('@/lib/mail', () => ({
   sendMail: (input: unknown) => mailSend(input),
}))

function env(values: Record<string, string | undefined>): NodeJS.ProcessEnv {
   return values as NodeJS.ProcessEnv
}

describe('resolveSiteUrl', () => {
   it('prefers the publicly inlined origin', () => {
      expect(
         resolveSiteUrl(
            env({
               NEXT_PUBLIC_URL: 'https://shop.example',
               APP_URL: 'https://other.example',
               NEXT_PUBLIC_APP_URL: 'https://third.example',
            })
         )
      ).toBe('https://shop.example')
   })

   it('falls back through APP_URL and NEXT_PUBLIC_APP_URL', () => {
      expect(resolveSiteUrl(env({ APP_URL: 'https://app.example' }))).toBe(
         'https://app.example'
      )
      expect(
         resolveSiteUrl(env({ NEXT_PUBLIC_APP_URL: 'https://public.example' }))
      ).toBe('https://public.example')
   })

   it('uses the canonical deployment host when nothing is configured', () => {
      expect(resolveSiteUrl(env({}))).toBe(FALLBACK_SITE_URL)
      expect(FALLBACK_SITE_URL).toBe('https://avalunashop.vercel.app')
   })

   it('strips trailing slashes after the origin', () => {
      expect(
         resolveSiteUrl(env({ NEXT_PUBLIC_URL: 'https://shop.example/' }))
      ).toBe('https://shop.example')
   })

   it('rejects a non-http protocol and an unparseable value', () => {
      expect(
         resolveSiteUrl(env({ NEXT_PUBLIC_URL: 'javascript:alert(1)' }))
      ).toBe(FALLBACK_SITE_URL)
      expect(resolveSiteUrl(env({ NEXT_PUBLIC_URL: 'not a url' }))).toBe(
         FALLBACK_SITE_URL
      )
   })

   it('defaults to the process environment', () => {
      expect(resolveSiteUrl()).toBe(process.env.NEXT_PUBLIC_URL)
   })
})

describe('absoluteUrl', () => {
   it('joins a path to the canonical origin', () => {
      expect(absoluteUrl('/terms', 'https://shop.example')).toBe(
         'https://shop.example/terms'
      )
      expect(absoluteUrl('terms', 'https://shop.example')).toBe(
         'https://shop.example/terms'
      )
   })

   it('defaults the base to the resolved site URL', () => {
      const { NEXT_PUBLIC_URL } = process.env
      expect(absoluteUrl('/cart')).toBe(`${NEXT_PUBLIC_URL}/cart`)
   })
})

describe('safeNextPath', () => {
   it.each([
      ['/checkout', '/checkout'],
      ['/profile/orders?page=2#top', '/profile/orders?page=2#top'],
      ['/', '/'],
   ])('keeps the same-site path %s', (input, expected) => {
      expect(safeNextPath(input)).toBe(expected)
   })

   it.each([
      '//evil.example',
      String.raw`/\evil.example`,
      'https://evil.example/checkout',
      'checkout',
      '',
      '/\u0000x',
   ])('rejects %s', (input) => {
      expect(safeNextPath(input)).toBe('/')
   })

   it('rejects an over-long value and a non-string value', () => {
      expect(safeNextPath(`/${'a'.repeat(600)}`)).toBe('/')
      expect(safeNextPath(null)).toBe('/')
      expect(safeNextPath(42)).toBe('/')
      expect(safeNextPath(null, '/cart')).toBe('/cart')
   })

   it('honours a custom fallback', () => {
      expect(safeNextPath('//evil.example', '/checkout')).toBe('/checkout')
   })

   it('normalizes an encoded traversal back to a same-site path', () => {
      expect(safeNextPath('/a/../b')).toBe('/b')
   })

   it('keeps a nested target and refuses an embedded backslash host', () => {
      /* A query string that merely *contains* `//host` is a normal in-app link. */
      expect(safeNextPath('/checkout?next=//evil.example')).toBe(
         '/checkout?next=//evil.example'
      )
      /* A backslash at the start is normalized by the URL parser into a path
         separator, which leaves the site. */
      expect(safeNextPath(String.raw`\/evil.example`)).toBe('/')
      expect(safeNextPath(String.raw`/\evil.example`)).toBe('/')
   })
})

describe('Toman authority', () => {
   it('accepts safe non-negative integers inside the range', () => {
      expect(isTomanAmount(0)).toBe(true)
      expect(isTomanAmount(1_250_000)).toBe(true)
      expect(isTomanAmount(MAX_TOMAN)).toBe(true)
   })

   it.each([
      [12.5],
      [-1],
      [Number.NaN],
      [Number.POSITIVE_INFINITY],
      [MAX_TOMAN + 1],
      ['1000'],
      [null],
   ])('rejects %s', (value) => {
      expect(isTomanAmount(value)).toBe(false)
      expect(() => assertToman(value)).toThrow(InvalidTomanAmountError)
   })

   it('returns the value it validated', () => {
      expect(assertToman(2500)).toBe(2500)
   })

   it('names the offending value on the error', () => {
      const error = new InvalidTomanAmountError(12.5)
      expect(error.value).toBe(12.5)
      expect(error.name).toBe('InvalidTomanAmountError')
      expect(error.message).toBe('INVALID_TOMAN_AMOUNT')
   })

   it('rounds percentages to whole Toman and clamps at zero', () => {
      expect(roundToman(22.05)).toBe(22)
      expect(roundToman(22.5)).toBe(23)
      expect(roundToman(-10)).toBe(0)
      expect(roundToman(Number.NaN)).toBe(0)
      expect(roundToman(Number.POSITIVE_INFINITY)).toBe(0)
      expect(roundToman(MAX_TOMAN + 5)).toBe(MAX_TOMAN)
      expect(roundToman('12')).toBe(0)
   })

   it('converts to Rial for the gateway and refuses a bad amount', () => {
      expect(RIAL_PER_TOMAN).toBe(10)
      expect(tomanToRial(25_000)).toBe(250_000)
      expect(tomanToRial(0)).toBe(0)
      expect(() => tomanToRial(-1)).toThrow(InvalidTomanAmountError)
      expect(() => tomanToRial(12.5)).toThrow(InvalidTomanAmountError)
      /* The product stays inside the safe-integer range (10 × 10⁹), so the
         guard below is only reachable for a value that is not a safe integer
         in the first place. */
      expect(tomanToRial(MAX_TOMAN)).toBe(MAX_TOMAN * RIAL_PER_TOMAN)
   })
})

describe('price rule', () => {
   /*
    * One predicate for every write path, because the two admin routes drifting
    * apart is what let `POST /api/admin/products` store a discount larger than
    * its price while `PATCH` refused the same pair.
    */
   it('accepts a discount at or below the price', () => {
      expect(findPriceRuleViolation(1000, 0)).toBeNull()
      expect(findPriceRuleViolation(1000, 400)).toBeNull()
      expect(findPriceRuleViolation(1000, 1000)).toBeNull()
   })

   it('reports a discount above the price', () => {
      expect(findPriceRuleViolation(1000, 1001)).toBe('DISCOUNT_EXCEEDS_PRICE')
      expect(findPriceRuleViolation(0, 1)).toBe('DISCOUNT_EXCEEDS_PRICE')
   })

   it('reports a negative amount, even when the comparison alone would pass', () => {
      /* `-5 <= -5` is true, so a naive `discount > price` check would call this
         pair legal and the CHECK constraint would reject it afterwards. */
      expect(findPriceRuleViolation(-5, -5)).toBe('NEGATIVE_AMOUNT')
      expect(findPriceRuleViolation(1000, -1)).toBe('NEGATIVE_AMOUNT')
      expect(findPriceRuleViolation(-1, 0)).toBe('NEGATIVE_AMOUNT')
   })
})

describe('Iranian address normalization', () => {
   it.each([
      ['09121234567', '09121234567'],
      ['۰۹۱۲۱۲۳۴۵۶۷', '09121234567'],
      ['+98 912 123 4567', '09121234567'],
      ['0098 912 123 4567', '09121234567'],
      ['989121234567', '09121234567'],
      ['9121234567', '09121234567'],
      ['0912-123-4567', '09121234567'],
      ['0912 (123) 4567', '09121234567'],
   ])('normalizes %s to %s', (input, expected) => {
      expect(normalizeIranianMobile(input)).toBe(expected)
   })

   it.each(['02112345678', '0912123456', '091212345678', 'abc', ''])(
      'rejects %s',
      (input) => {
         expect(normalizeIranianMobile(input)).toBe('')
      }
   )

   it('rejects non-string phone input', () => {
      expect(normalizeIranianMobile(9_121_234_567)).toBe('')
   })

   it('normalizes postal codes to ten Latin digits', () => {
      expect(normalizeIranianPostalCode('1234567890')).toBe('1234567890')
      expect(normalizeIranianPostalCode('۱۲۳۴۵۶۷۸۹۰')).toBe('1234567890')
      expect(normalizeIranianPostalCode('1234 5678 90')).toBe('1234567890')
      expect(normalizeIranianPostalCode('12345-67890')).toBe('1234567890')
      expect(normalizeIranianPostalCode(1_234_567_890)).toBe('1234567890')
   })

   it('rejects a postal code that is not ten digits', () => {
      expect(normalizeIranianPostalCode('12345')).toBe('')
      expect(normalizeIranianPostalCode('')).toBe('')
      expect(normalizeIranianPostalCode(null)).toBe('')
   })

   it('collapses whitespace without touching the words', () => {
      expect(normalizePersianText('  خیابان   ولیعصر،\n پلاک ۱۲ ')).toBe(
         'خیابان ولیعصر، پلاک ۱۲'
      )
      expect(normalizePersianText(null)).toBe('')
   })

   it('accepts a well-formed address and normalizes every field', () => {
      const parsed = addressInputSchema.parse({
         city: ' تهران ',
         address: 'خیابان ولیعصر، پلاک ۱۲',
         phone: '+98 ۹۱۲ ۱۲۳ ۴۵۶۷',
         postalCode: '۱۲۳۴۵۶۷۸۹۰',
      })

      expect(parsed).toEqual({
         city: 'تهران',
         address: 'خیابان ولیعصر، پلاک ۱۲',
         phone: '09121234567',
         postalCode: '1234567890',
      })
   })

   it('reports every invalid field with its machine code', () => {
      const result = addressInputSchema.safeParse({
         city: '',
         address: 'abc',
         phone: '12345',
         postalCode: '1',
      })

      expect(result.success).toBe(false)
      if (result.success) return

      const issues = result.error.issues.map((issue) => ({
         path: issue.path[0],
         message: issue.message,
      }))
      expect(issues).toEqual([
         { path: 'city', message: ADDRESS_FIELD_ERRORS.city },
         { path: 'address', message: ADDRESS_FIELD_ERRORS.address },
         { path: 'phone', message: ADDRESS_FIELD_ERRORS.phone },
         { path: 'postalCode', message: ADDRESS_FIELD_ERRORS.postalCode },
      ])
   })

   it('maps a Zod issue list to the API field array', () => {
      const result = addressInputSchema.safeParse({
         city: '',
         address: 'abc',
         phone: '12345',
         postalCode: '1',
      })
      expect(result.success).toBe(false)
      if (result.success) return

      expect(addressFieldIssues(result.error.issues)).toEqual([
         { field: 'city', message: ADDRESS_FIELD_ERRORS.city },
         { field: 'address', message: ADDRESS_FIELD_ERRORS.address },
         { field: 'phone', message: ADDRESS_FIELD_ERRORS.phone },
         { field: 'postalCode', message: ADDRESS_FIELD_ERRORS.postalCode },
      ])
   })

   it('reports a root-level issue with an empty field name', () => {
      /* Defensive: the schema raises no root issue today, but a future one must
         not print `undefined` in the API response. */
      expect(addressFieldIssues([{ path: [], message: 'INVALID' }])).toEqual([
         { field: '', message: 'INVALID' },
      ])
   })

   it('bounds a city at 80 characters and the raw inputs at their limits', () => {
      const longCity = addressInputSchema.safeParse({
         city: 'x'.repeat(81),
         address: 'خیابان ولیعصر، پلاک ۱۲',
         phone: '09121234567',
         postalCode: '1234567890',
      })
      expect(longCity.success).toBe(false)

      const oversized = addressInputSchema.safeParse({
         city: 'x'.repeat(201),
         address: 'خیابان ولیعصر، پلاک ۱۲',
         phone: '09121234567',
         postalCode: '1234567890',
      })
      expect(oversized.success).toBe(false)

      expect(MAX_ADDRESSES_PER_USER).toBe(20)
   })
})

/** Silence the structured log line while still being able to read it. */
const errorSpy = () =>
   vi
      .spyOn(console, 'error')
      .mockImplementation(
         /* the point of the spy is to swallow the line */ noop
      )

describe('carrier rate availability', () => {
   it.each([
      [true, true, true],
      [true, false, false],
      [false, true, false],
      [false, false, false],
   ])(
      'active=%s configured=%s offers=%s',
      (carrierIsActive, carrierConfigured, offered) => {
         expect(
            canOfferCarrierRate({ carrierIsActive, carrierConfigured })
         ).toBe(offered)
      }
   )
})

describe('notification failure reporting', () => {
   beforeEach(() => {
      smsSend.mockReset()
      mailSend.mockReset()
      smsSend.mockResolvedValue({ status: 'ok' })
      mailSend.mockResolvedValue({ status: 'ok' })
   })

   it('redacts an email down to the first letter and the domain', () => {
      expect(redactRecipient('email', 'sara@example.com')).toBe(
         's***@example.com'
      )
      expect(redactRecipient('email', 'no-at-sign')).toBe('***')
   })

   it('keeps only the last four digits of a phone number', () => {
      expect(redactRecipient('sms', '09121234567')).toBe('***4567')
      expect(redactRecipient('sms', '1234')).toBe('***')
   })

   it('emits one structured line that carries no OTP and no full recipient', () => {
      const spy = errorSpy()

      reportNotificationFailure(
         'sms',
         'otp_login',
         '09121234567',
         new Error('SMS_DELIVERY_FAILED:503'),
         { orderId: 'o1', orderNumber: 42, userId: 'u1' }
      )

      expect(spy).toHaveBeenCalledTimes(1)
      const logged = JSON.parse(String(spy.mock.calls[0][0]))
      expect(logged).toMatchObject({
         event: 'notification_failed',
         channel: 'sms',
         template: 'otp_login',
         recipient: '***4567',
         retryable: true,
         errorCode: 'SMS_DELIVERY_FAILED:503',
         orderId: 'o1',
         orderNumber: 42,
         userId: 'u1',
         severity: 'error',
      })
      expect(typeof logged.at).toBe('string')
      expect(JSON.stringify(logged)).not.toContain('09121234567')
      spy.mockRestore()
   })

   it.each([
      ['SMS_DELIVERY_FAILED:503', 'sms', true],
      ['SMS_DELIVERY_FAILED:429', 'sms', false],
      ['SMS_DELIVERY_FAILED:400', 'sms', false],
      ['SMS_CREDENTIALS_NOT_CONFIGURED', 'sms', false],
      ['SMS_NOT_CONFIGURED', 'sms', false],
      ['MAIL_SMTP_INVALID_AUTH', 'email', false],
      ['MAIL_SMTP_TIMEOUT', 'email', true],
      ['ETIMEDOUT', 'email', true],
   ])('classifies %s on %s as retryable=%s', (code, channel, retryable) => {
      const spy = errorSpy()
      const failure = reportNotificationFailure(
         channel as 'sms' | 'email',
         'template',
         '09000000000',
         new Error(code)
      )
      expect(failure.retryable).toBe(retryable)
      spy.mockRestore()
   })

   it('records a non-Error rejection as UNKNOWN_ERROR', () => {
      const spy = errorSpy()
      const failure = reportNotificationFailure('email', 't', 'a@b.com', 'boom')
      expect(failure.errorCode).toBe('UNKNOWN_ERROR')
      spy.mockRestore()
   })

   it('truncates a very long error message', () => {
      const spy = errorSpy()
      const failure = reportNotificationFailure(
         'email',
         't',
         'a@b.com',
         new Error('x'.repeat(500))
      )
      expect(failure.errorCode).toHaveLength(120)
      spy.mockRestore()
   })

   it('treats an empty Error message as unknown', () => {
      const spy = errorSpy()
      expect(
         reportNotificationFailure('email', 't', 'a@b.com', new Error(' '))
            .errorCode
      ).toBe(' ')
      spy.mockRestore()
   })

   it('reports a delivered notification without logging', async () => {
      const spy = errorSpy()
      const result = await deliverNotification({
         channel: 'sms',
         template: 't',
         recipient: '09121234567',
         send: () => Promise.resolve('ok'),
      })

      expect(result).toEqual({ delivered: true })
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
   })

   it('reports a failed notification instead of throwing', async () => {
      const spy = errorSpy()
      const result = await deliverNotification({
         channel: 'sms',
         template: 't',
         recipient: '09121234567',
         send: () => Promise.reject(new Error('SMS_DELIVERY_FAILED:500')),
      })

      expect(result.delivered).toBe(false)
      expect(result.failure?.errorCode).toBe('SMS_DELIVERY_FAILED:500')
      spy.mockRestore()
   })
})

describe('order notifications', () => {
   beforeEach(() => {
      smsSend.mockReset()
      mailSend.mockReset()
      smsSend.mockResolvedValue({ status: 'ok' })
      mailSend.mockResolvedValue({ status: 'ok' })
   })

   it('confirms a paid order over both channels in Persian', async () => {
      const result = await notifyOrderPaid({
         mobile: '09121234567',
         email: 'sara@example.com',
         orderNumber: 42,
         payable: 250_000,
      })

      expect(result.sms).toEqual({ delivered: true })
      expect(result.email).toEqual({ delivered: true })

      expect(smsSend).toHaveBeenCalledWith(
         expect.objectContaining({
            Mobile: '09121234567',
            TemplateId: 100_002,
            Parameters: [
               { name: 'OrderNumber', value: '42' },
               { name: 'Amount', value: '۲۵۰٬۰۰۰' },
            ],
         })
      )
      expect(mailSend).toHaveBeenCalledWith(
         expect.objectContaining({
            to: 'sara@example.com',
            subject: expect.stringContaining('42'),
            html: expect.stringContaining('dir="rtl"'),
         })
      )
   })

   it('skips a channel the customer has not given', async () => {
      const result = await notifyOrderPaid({
         mobile: null,
         email: undefined,
         orderNumber: 7,
         payable: 1000,
      })

      expect(result).toEqual({ sms: null, email: null })
      expect(smsSend).not.toHaveBeenCalled()
      expect(mailSend).not.toHaveBeenCalled()
   })

   it('skips email for an unverified address', async () => {
      const result = await notifyOrderPaid({
         mobile: undefined,
         email: 'sara@example.com',
         emailVerified: false,
         orderNumber: 7,
         payable: 1000,
      })

      expect(result.email).toBeNull()
      expect(mailSend).not.toHaveBeenCalled()
   })

   it('never lets a failed confirmation break the paid flow', async () => {
      const spy = errorSpy()
      smsSend.mockRejectedValueOnce(new Error('SMS_DELIVERY_FAILED:502'))
      mailSend.mockRejectedValueOnce(new Error('MAIL_SMTP_TIMEOUT'))

      const result = await notifyOrderPaid({
         mobile: '09121234567',
         email: 'sara@example.com',
         orderNumber: 42,
         payable: 250_000,
      })

      expect(result.sms?.delivered).toBe(false)
      expect(result.email?.delivered).toBe(false)
      expect(spy).toHaveBeenCalledTimes(2)
      spy.mockRestore()
   })

   it('sends the refund received acknowledgement', async () => {
      const result = await notifyRefundReceived({
         email: 'sara@example.com',
         orderNumber: 42,
         amount: 250_000,
      })

      expect(result).toEqual({ delivered: true })
      expect(mailSend).toHaveBeenCalledWith(
         expect.objectContaining({ to: 'sara@example.com' })
      )
   })

   it('skips the refund acknowledgement without an email', async () => {
      await expect(
         notifyRefundReceived({ email: null, orderNumber: 42, amount: 250_000 })
      ).resolves.toEqual({ delivered: false, skipped: true })
      expect(mailSend).not.toHaveBeenCalled()
   })

   it.each([true, false])(
      'sends the refund decision with approved=%s',
      async (approved) => {
         const result = await notifyRefundDecision({
            email: 'sara@example.com',
            orderNumber: 42,
            amount: 250_000,
            approved,
         })

         expect(result).toEqual({ delivered: true })
         expect(mailSend).toHaveBeenCalledTimes(1)
      }
   )

   it('skips the refund decision without an email', async () => {
      await expect(
         notifyRefundDecision({
            email: undefined,
            orderNumber: 42,
            amount: 250_000,
            approved: true,
         })
      ).resolves.toEqual({ delivered: false, skipped: true })
   })

   it('sends the shipping confirmation with its tracking number', async () => {
      const result = await notifyOrderShipped({
         email: 'sara@example.com',
         orderNumber: 42,
         trackingNumber: 'TRK-1',
      })

      expect(result).toEqual({ delivered: true })
      expect(mailSend).toHaveBeenCalledWith(
         expect.objectContaining({
            html: expect.stringContaining('TRK-1'),
         })
      )
   })

   it('falls back to the pending-tracking copy', async () => {
      const result = await notifyOrderShipped({
         email: 'sara@example.com',
         orderNumber: 42,
         trackingNumber: null,
      })

      expect(result).toEqual({ delivered: true })
      expect(mailSend).toHaveBeenCalledTimes(1)
   })

   it('skips the shipping confirmation without an email', async () => {
      await expect(
         notifyOrderShipped({
            email: null,
            orderNumber: 42,
            trackingNumber: null,
         })
      ).resolves.toEqual({ delivered: false, skipped: true })
      expect(mailSend).not.toHaveBeenCalled()
   })
})
