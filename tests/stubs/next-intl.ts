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
