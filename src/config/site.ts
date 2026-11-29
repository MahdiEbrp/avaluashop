import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'

const siteT = createTranslator({ locale: 'fa', messages, namespace: 'site' })

const config = {
   name: siteT('name'),
   handle: '@avaluashop',
   url: 'https://avaluashop.vercel.app',
   ogImage:
      'https://og-image.vercel.app/AvalonaShop.png?theme=light&md=1&fontSize=100px',
   description: siteT('description'),
   links: {
      site: 'https://avaluashop.vercel.app',
      support: 'mailto:hello@avaluashop.com',
      instagram: 'https://instagram.com/avaluashop',
      github: 'https://github.com/avaluashop',
   },
}

export default config
