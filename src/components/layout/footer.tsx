import config from '@/config/site'
import { InstagramLogoIcon } from '@radix-ui/react-icons'
import {
   RotateCcwIcon,
   ShieldCheckIcon,
   TruckIcon,
   BadgeCheckIcon,
} from 'lucide-react'
import { getYear } from 'date-fns-jalali'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { Logo } from './logo'
import { FooterLinkGroups, type FooterLinkGroup } from './footer-link-groups'
import { NewsletterForm } from './newsletter-form'

/**
 * Digikala-style footer: trust promises, link columns (accordion on mobile),
 * newsletter and the social row. Server component; interactive islands are
 * client components.
 */
export default function Footer() {
   const t = useTranslations('footer')

   const groups: FooterLinkGroup[] = [
      {
         title: t('buyingGuide'),
         links: [
            { title: t('faq'), href: '/faq' },
            { title: t('terms'), href: '/terms' },
            { title: t('shippingPolicy'), href: '/shipping' },
            { title: t('returnsPolicy'), href: '/returns' },
            { title: t('privacy'), href: '/privacy' },
         ],
      },
      {
         title: config.name,
         links: [
            { title: t('aboutUs'), href: '/about' },
            { title: t('contactUs'), href: '/contact' },
            { title: t('blog'), href: '/blog' },
         ],
      },
      {
         title: t('support'),
         links: [
            { title: t('trackOrder'), href: '/profile/orders' },
            { title: t('wishlist'), href: '/wishlist' },
            { title: t('myAddresses'), href: '/profile/addresses' },
         ],
      },
   ]

   const trust = [
      { icon: ShieldCheckIcon, label: t('trustOriginality') },
      { icon: RotateCcwIcon, label: t('trustReturns') },
      { icon: TruckIcon, label: t('trustShipping') },
      { icon: BadgeCheckIcon, label: t('trustPayment') },
   ]

   return (
      <footer className="mt-12 w-full border-t border-border bg-card" dir="rtl">
         {/* Trust promises */}
         <div className="border-b border-border">
            <div className="mx-auto grid max-w-screen-2xl grid-cols-2 gap-3 px-4 py-5 sm:grid-cols-4 lg:px-24 xl:px-32 2xl:px-48">
               {trust.map(({ icon: Icon, label }) => (
                  <div
                     key={label}
                     className="flex items-center gap-2"
                  >
                     <span
                        aria-hidden="true"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-digikala-soft text-digikala"
                     >
                        <Icon className="h-5 w-5" />
                     </span>
                     <span className="text-[10px] font-bold leading-4 text-foreground md:text-[11px]">
                        {label}
                     </span>
                  </div>
               ))}
            </div>
         </div>

         {/* Links + newsletter */}
         <div className="mx-auto grid max-w-screen-2xl gap-6 px-4 py-8 md:grid-cols-12 lg:px-24 xl:px-32 2xl:px-48">
            <div className="md:col-span-3">
               <Logo />
               <p className="mt-3 max-w-xs text-[11px] leading-6 text-muted-foreground">
                  {t('tagline')}
               </p>
               <p className="mt-3 text-[10px] leading-5 text-muted-foreground">
                  {t('copyright', {
                     year: String(getYear(new Date())),
                     name: config.name,
                  })}
               </p>
            </div>
            <div className="md:col-span-6">
               <FooterLinkGroups groups={groups} />
            </div>
            <div className="md:col-span-3">
               <NewsletterForm />
            </div>
         </div>

         {/* Social row */}
         <div className="border-t border-border">
            <div className="mx-auto flex max-w-screen-2xl items-center justify-end gap-3 px-4 py-4 lg:px-24 xl:px-32 2xl:px-48">
               <a
                  href={config.links.instagram}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t('instagramAria')}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground transition hover:bg-secondary hover:text-digikala"
               >
                  <InstagramLogoIcon className="h-5 w-5" />
               </a>
            </div>
         </div>
      </footer>
   )
}
