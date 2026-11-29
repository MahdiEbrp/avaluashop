import {
   PolicyPage,
   policySections,
} from '@/components/native/policy-page'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata(): Promise<Metadata> {
   const t = await getTranslations('shippingPolicy')

   return { title: t('title'), description: t('intro') }
}

/**
 * Delivery information.
 *
 * Shipping is priced by the administrator as a manual/flat rate (the live
 * carrier adapters are deliberately disabled until credentials exist), so this
 * page explains that the cost is shown at checkout rather than promising a
 * third-party calculator.
 */
export default async function ShippingPolicyPage() {
   return (
      <PolicyPage
         namespace="shippingPolicy"
         sections={await policySections('shippingPolicy', 5)}
      />
   )
}
