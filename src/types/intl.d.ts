import type messages from '@/message/fa.json'

declare module 'next-intl' {
   interface AppConfig {
      Messages: typeof messages
   }
}
