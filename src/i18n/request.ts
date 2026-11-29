import messages from '@/message/fa.json'
import { getRequestConfig } from 'next-intl/server'

export default getRequestConfig(() => ({
   locale: 'fa',
   messages,
}))
