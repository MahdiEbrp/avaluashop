import messages from '@/message/fa.json'
import { type ClassValue, clsx } from 'clsx'
import { createTranslator } from 'next-intl'
import { NextResponse } from 'next/server'
import { twMerge } from 'tailwind-merge'
import { ZodError, z } from 'zod'

export function cn(...inputs: ClassValue[]) {
   return twMerge(clsx(inputs))
}

/* Re-exported so callers keep one import for URL helpers. The canonical
   resolution (and its fallback) lives in `src/lib/site-url.ts`. */
export { absoluteUrl } from '@/lib/site-url'

/**
 * Narrows away `null` and `undefined`.
 *
 * Declared as a type predicate on purpose: callers use it as a guard
 * (`isVariableValid(cart.items) && cart.items.map(...)`), which only removes the
 * error under `strictNullChecks` if TypeScript can see the narrowing. Without
 * the predicate every guard still compiled as "maybe null" and each call site
 * needed its own assertion.
 */
export function isVariableValid<T>(
   variable: T | null | undefined
): variable is T {
   return variable !== null && variable !== undefined
}

export function validateBoolean<T>(
   variable: T | null | undefined,
   value: T
): variable is T {
   return isVariableValid(variable) && variable === value
}

export function isMacOs() {
   return globalThis.navigator.userAgent.includes('Mac')
}

export function getErrorResponse(
   status = 500,
   message: string,
   errors: ZodError | null = null
) {
   console.error({ errors, status, message })

   return new NextResponse(
      JSON.stringify({
         status: status < 500 ? 'fail' : 'error',
         message,
         errors: errors ? z.flattenError(errors) : null,
      }),
      {
         status,
         headers: { 'Content-Type': 'application/json' },
      }
   )
}

const persianNumberFormatter = new Intl.NumberFormat('fa-IR', {
   maximumFractionDigits: 0,
})

const commonT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})

export const formatter = {
   format: (value: number) =>
      commonT('toman', {
         amount: persianNumberFormatter.format(Math.round(value)),
      }),
}
