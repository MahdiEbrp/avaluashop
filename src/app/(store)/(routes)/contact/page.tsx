import config from '@/config/site'
import {
   PolicyPage,
   policySections,
} from '@/components/native/policy-page'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata(): Promise<Metadata> {
   const t = await getTranslations('contactPage')

   return { title: t('title'), description: t('intro') }
}

/** Contact and support channels, plus the response-time expectation. */
export default async function ContactPage() {
   const t = await getTranslations('contactPage')

   return (
      <PolicyPage
         namespace="contactPage"
         sections={await policySections('contactPage', 2)}
         extra={
            <dl className="grid gap-3 rounded-xl border border-border p-4 text-sm sm:grid-cols-2">
               <div>
                  <dt className="text-muted-foreground">{t('emailLabel')}</dt>
                  <dd>
                     <a
                        className="text-primary hover:underline"
                        href={config.links.support}
                     >
                        {config.supportEmail}
                     </a>
                  </dd>
               </div>
               <div>
                  <dt className="text-muted-foreground">{t('phoneLabel')}</dt>
                  <dd>
                     <a
                        className="text-primary hover:underline"
                        href={`tel:${config.supportPhone}`}
                        dir="ltr"
                     >
                        {config.supportPhone}
                     </a>
                  </dd>
               </div>
               <div>
                  <dt className="text-muted-foreground">{t('hoursLabel')}</dt>
                  <dd>{config.supportHours}</dd>
               </div>
               <div>
                  <dt className="text-muted-foreground">{t('addressLabel')}</dt>
                  <dd>{config.address}</dd>
               </div>
            </dl>
         }
      />
   )
}
