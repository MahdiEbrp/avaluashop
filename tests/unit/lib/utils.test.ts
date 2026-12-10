import {
   absoluteUrl,
   cn,
   formatter,
   getErrorResponse,
   isVariableValid,
} from '@/lib/utils'
import { z } from 'zod'

describe('cn', () => {
   it('merges conflicting tailwind classes, last wins', () => {
      expect(cn('p-2', 'p-5')).toBe('p-5')
      expect(cn('text-sm', false, undefined, 'font-bold')).toBe(
         'text-sm font-bold'
      )
   })

   it('accepts arrays and objects', () => {
      expect(cn(['p-1', 'm-1'], { hidden: false, block: true })).toBe(
         'p-1 m-1 block'
      )
   })
})

describe('absoluteUrl', () => {
   /* `absoluteUrl` now delegates to `resolveSiteUrl`, which prefers the
      publicly-inlined `NEXT_PUBLIC_URL`. `tests/setup.ts` pins that to
      http://localhost:3000, so a bare call uses it. */
   it('prefixes the resolved site url', () => {
      expect(absoluteUrl('/cart')).toBe('http://localhost:3000/cart')
   })

   it('accepts an explicit base for callers that already know the origin', () => {
      expect(absoluteUrl('cart', 'https://shop.example')).toBe(
         'https://shop.example/cart'
      )
   })
})

describe('isVariableValid', () => {
   it.each([
      [0, true],
      ['', true],
      [false, true],
      [null, false],
      [undefined, false],
      [{}, true],
   ])('isVariableValid(%s) is %s', (value, expected) => {
      expect(isVariableValid(value)).toBe(expected)
   })
})

describe('getErrorResponse', () => {
   it('labels 4xx as fail', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      const response = getErrorResponse(404, 'NOT FOUND')

      expect(response.status).toBe(404)
      expect(response.headers.get('content-type')).toBe('application/json')
      await expect(response.json()).resolves.toEqual({
         status: 'fail',
         message: 'NOT FOUND',
         errors: null,
      })
   })

   it('labels 5xx as error and defaults to 500', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      const response = getErrorResponse(undefined, 'BOOM')

      expect(response.status).toBe(500)
      await expect(response.json()).resolves.toMatchObject({ status: 'error' })
   })

   it('flattens validation errors', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {
         /* noop */
      })

      const schema = z.object({ email: z.email(), age: z.number() })
      const parsed = schema.safeParse({ email: 'nope', age: 'old' })

      const response = getErrorResponse(422, 'INVALID', parsed.error)
      const body = (await response.json()) as {
         errors: { fieldErrors: Record<string, string[]> }
      }

      expect(body.errors.fieldErrors.email.length).toBeGreaterThan(0)
      expect(body.errors.fieldErrors.age.length).toBeGreaterThan(0)
   })

   /*
    * The status decides whether this is an incident.
    *
    * 82 of the 112 call sites pass a 4xx — an expired token, a page that is not
    * there, a form that failed validation. Logging those as errors is how the
    * error stream stops being worth alerting on, and the failures that matter
    * are then the ones that get lost in it.
    */
   it.each([
      [400, 'BAD REQUEST'],
      [401, 'UNAUTHORIZED'],
      [403, 'FORBIDDEN'],
      [404, 'NOT FOUND'],
      [409, 'CONFLICT'],
      [415, 'UNSUPPORTED'],
      [422, 'INVALID'],
   ])('does not log a %i', (status, message) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {
         /* captured */
      })

      expect(getErrorResponse(status, message).status).toBe(status)
      expect(error).not.toHaveBeenCalled()

      error.mockRestore()
   })

   it('logs a 5xx as one structured request_error line', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {
         /* captured */
      })

      expect(getErrorResponse(500, 'INTERNAL_ERROR').status).toBe(500)

      expect(error).toHaveBeenCalledTimes(1)
      expect(JSON.parse(String(error.mock.calls[0][0]))).toMatchObject({
         event: 'request_error',
         severity: 'error',
         errorCode: 'INTERNAL_ERROR',
         status: 500,
      })

      error.mockRestore()
   })

   it('names only the fields that failed, never their values', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {
         /* captured */
      })
      const schema = z.object({
         email: z.email(),
         password: z.string().min(20),
      })
      const parsed = schema.safeParse({ email: 'nope', password: 'hunter2' })

      getErrorResponse(500, 'INTERNAL_ERROR', parsed.error)

      const line = String(error.mock.calls[0][0])

      expect(JSON.parse(line).fieldErrors).toEqual(['email', 'password'])
      /* The submitted value is exactly what must not be in a log. */
      expect(line).not.toContain('hunter2')

      error.mockRestore()
   })
})

describe('formatter', () => {
   it('renders Persian Toman currency', () => {
      expect(formatter.format(12.5)).toBe('۱۳ تومان')
   })

   it('renders a bare count with no currency unit', () => {
      /* `format` is money and appends «تومان». Using it for a count printed
         «۳۰ تومان» as a stock level and «۱۲ تومان» as a sales figure, so the
         unit-free spelling needs its own call — and a test, because the two are
         one keystroke apart at the call site. */
      expect(formatter.number(30)).toBe('۳۰')
      expect(formatter.number(12.5)).toBe('۱۳')
      expect(formatter.number(0)).toBe('۰')
   })

   it('compacts a chart axis without hardcoding «میلیون»', () => {
      /* The units come from `Intl`, so they are correct Persian and move with
         the locale. A hand-written «م»/«ه» table would be a second source. */
      /* `Intl` joins the number and the unit with a NO-BREAK SPACE (U+00A0),
         not a regular space — «۱۲ هزار» must never wrap between the two.
         Written as an escape so the difference is visible in the source
         instead of hiding in two strings that look identical. */
      expect(formatter.compact(950)).toBe('۹۵۰')
      expect(formatter.compact(12_000)).toBe('۱۲\u00A0هزار')
      expect(formatter.compact(2_500_000)).toBe('۲٫۵\u00A0میلیون')
      /* One decimal, not zero: neighbouring gridlines must stay tellable
         apart. `maximumFractionDigits: 0` would print «۲ میلیون» and
         «۳ میلیون» for three million. */
      expect(formatter.compact(3_000_000)).toBe('۳\u00A0میلیون')
   })
})
