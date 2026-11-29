import messages from '@/message/fa.json'
import { type ClassValue, clsx } from 'clsx'
import { createTranslator } from 'next-intl'
import { NextResponse } from 'next/server'
import { twMerge } from 'tailwind-merge'
import { ZodError, z } from 'zod'

export function cn(...inputs: ClassValue[]) {
   return twMerge(clsx(inputs))
}

export function absoluteUrl(path: string) {
   return `${process.env.NEXT_PUBLIC_APP_URL}${path}`
}

export function isVariableValid(variable) {
   return variable !== null && variable !== undefined
}

export function validateBoolean(variable, value) {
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
