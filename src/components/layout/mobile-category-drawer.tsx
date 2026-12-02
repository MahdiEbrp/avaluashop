'use client'

import { Drawer } from '@/components/ui/drawer'
import { useMobileMenu } from '@/state/MobileMenu'
import { ChevronLeftIcon, HomeIcon, InfoIcon, MailIcon, PackageIcon, PhoneIcon, HelpCircleIcon } from 'lucide-react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

export interface DrawerCategory {
   id: string
   title: string
   productCount: number
}

const faCount = new Intl.NumberFormat('fa-IR')

/**
 * The mobile category drawer shared by the header hamburger and the bottom
 * nav's «دسته‌بندی» tab (state lives in `MobileMenuProvider`). Lists the real
 * catalog categories plus the footer routes.
 */
export function MobileCategoryDrawer({
   categories,
}: Readonly<{ categories: DrawerCategory[] }>) {
   const t = useTranslations('mobileMenu')
   const { isOpen, close } = useMobileMenu()
   const pathname = usePathname()

   /* Close after any client-side navigation. */
   useEffect(() => {
      close()
   }, [pathname, close])

   const links = [
      { href: '/', label: t('home'), icon: HomeIcon },
      { href: '/products', label: t('allProducts'), icon: PackageIcon },
      { href: '/about', label: t('about'), icon: InfoIcon },
      { href: '/contact', label: t('contact'), icon: PhoneIcon },
      { href: '/faq', label: t('faq'), icon: HelpCircleIcon },
   ]

   return (
      <Drawer isOpen={isOpen} onClose={close} title={t('title')} side="right" closeLabel={t('close')}>
         <nav aria-label={t('title')} className="flex h-full flex-col p-3">
            <p className="px-2 pb-1 pt-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
               {t('categoriesLabel')}
            </p>
            <ul className="flex flex-col">
               {categories.map((category) => (
                  <li key={category.id}>
                     <Link
                        href={`/products?category=${encodeURIComponent(category.title)}`}
                        className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-foreground transition hover:bg-secondary"
                     >
                        <span className="line-clamp-1">{category.title}</span>
                        <span className="flex shrink-0 items-center gap-1 text-[10px] tabular-nums text-muted-foreground">
                           {faCount.format(category.productCount)}
                           <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
                        </span>
                     </Link>
                  </li>
               ))}
            </ul>

            <p className="mt-4 px-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
               {t('pagesLabel')}
            </p>
            <ul className="flex flex-col">
               {links.map((link) => {
                  const Icon = link.icon
                  return (
                     <li key={link.href}>
                        <Link
                           href={link.href}
                           className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-foreground transition hover:bg-secondary"
                        >
                           <Icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                           {link.label}
                        </Link>
                     </li>
                  )
               })}
            </ul>

            <div className="mt-auto border-t border-border p-3">
               <Link
                  href="/contact"
                  className="flex items-center gap-2 text-xs text-muted-foreground transition hover:text-digikala"
               >
                  <MailIcon className="h-4 w-4" aria-hidden="true" />
                  {t('contactHint')}
               </Link>
            </div>
         </nav>
      </Drawer>
   )
}
