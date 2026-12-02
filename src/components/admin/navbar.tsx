import { MainNav } from '@/components/admin/main-nav'
import { AdminMobileNav } from '@/components/admin/mobile-nav'
import { ThemeToggle } from '@/components/admin/theme-toggle'
import { ExternalLink, Store } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

import { LogoutButton } from './logout-button'

export default function Navbar() {
   const t = useTranslations('adminNav')

   return (
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-xl">
         <div className="flex h-16 items-center justify-between gap-2 px-5.5 md:px-16 lg:px-24 xl:px-32 2xl:px-48">
            <Link
               href="/admin"
               className="group flex shrink-0 items-center gap-2.5"
               aria-label={t('panelTitle')}
            >
               <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm transition-transform group-hover:scale-105">
                  <Store className="h-5 w-5" aria-hidden />
               </span>
               <span className="hidden flex-col leading-tight sm:flex">
                  <span className="text-sm font-extrabold tracking-tight">
                     {t('panelTitle')}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                     {t('panelSubtitle')}
                  </span>
               </span>
            </Link>
            <div className="flex shrink-0 items-center gap-2">
               <Link
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('viewSiteAria')}
                  className="hidden h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-muted-foreground shadow-sm transition-all hover:border-primary/40 hover:text-primary sm:inline-flex"
               >
                  {t('viewSite')}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
               </Link>
               <ThemeToggle />
               <LogoutButton />
               <AdminMobileNav />
            </div>
         </div>
         <div className="hidden h-12 items-center border-t border-border/60 px-5.5 md:px-16 lg:flex lg:px-24 xl:px-32 2xl:px-48">
            <MainNav />
         </div>
      </header>
   )
}
