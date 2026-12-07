import { resolveSiteUrl } from '@/lib/site-url'
import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'

const siteT = createTranslator({ locale: 'fa', messages, namespace: 'site' })

/* Resolved once from `NEXT_PUBLIC_URL` (fallback: the Vercel deployment) so
   metadata, share cards and structured data all agree on the origin. */
const siteUrl = resolveSiteUrl()

const config = {
   name: siteT('name'),
   handle: '@avalunashop',
   url: siteUrl,
   ogImage:
      'https://og-image.vercel.app/AvalunaShop.png?theme=light&md=1&fontSize=100px',
   description: siteT('description'),
   /* Support channels shown on the contact page, the policy pages and the
      footer. Kept here so a change does not have to be repeated in JSX. */
   supportEmail: 'hello@avalunashop.com',
   supportPhone: '+982191001234',
   supportHours: 'شنبه تا چهارشنبه، ۹ تا ۱۷ — پنجشنبه ۹ تا ۱۳',
   address: 'تهران، خیابان ولیعصر، پلاک ۱۲۰۰، واحد ۵',
   links: {
      site: siteUrl,
      support: 'mailto:hello@avalunashop.com',
      instagram: 'https://instagram.com/avalunashop',
      github: 'https://github.com/MahdiEbrp/avalunashop',
   },
}

export default config
