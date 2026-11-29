import messages from '@/message/fa.json'
import { createTranslator } from 'use-intl'

export function getTranslations(namespace?: string) {
   return Promise.resolve(
      createTranslator({
         locale: 'fa',
         messages,
         namespace: namespace as never,
      })
   )
}

export function getLocale() {
   return Promise.resolve('fa')
}

export function getMessages() {
   return Promise.resolve(messages)
}

export function getRequestConfig<T>(factory: T): T {
   return factory
}
