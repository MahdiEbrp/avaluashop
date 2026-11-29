import messages from '@/message/fa.json'
import type { ReactNode } from 'react'
import { createTranslator } from 'use-intl'

export { createTranslator } from 'use-intl'

const translatorCache = new Map<string, ReturnType<typeof createTranslator>>()

export function NextIntlClientProvider({
   children,
}: Readonly<{
   children: ReactNode
   locale?: string
   messages?: unknown
}>) {
   return children
}

export function useTranslations(namespace?: string) {
   const key = namespace ?? ''
   let cached = translatorCache.get(key)
   if (!cached) {
      cached = createTranslator({
         locale: 'fa',
         messages,
         namespace: namespace as never,
      })
      translatorCache.set(key, cached)
   }
   return cached
}

export function useLocale() {
   return 'fa'
}

export function useMessages() {
   return messages
}

/**
 * `useFormatter` doubles.
 *
 * The real hook formats through `Intl` with the active locale. The tests only
 * assert that a value reached the screen, so `number`/`dateTime` use plain
 * `Intl` formatting and every other helper falls back to `String`.
 */
export function useFormatter() {
   return {
      number: (value: number, options?: Intl.NumberFormatOptions) =>
         new Intl.NumberFormat('fa-IR', options).format(value),
      dateTime: (value: Date, options?: Intl.DateTimeFormatOptions) =>
         new Intl.DateTimeFormat('fa-IR', options).format(value),
      dateTimeRange: (from: Date, to: Date) =>
         `${new Intl.DateTimeFormat('fa-IR').format(from)} – ${new Intl.DateTimeFormat('fa-IR').format(to)}`,
      relativeTime: (value: number, unit: Intl.RelativeTimeFormatUnit) =>
         new Intl.RelativeTimeFormat('fa-IR').format(value, unit),
      list: (items: string[]) => new Intl.ListFormat('fa-IR').format(items),
   }
}
