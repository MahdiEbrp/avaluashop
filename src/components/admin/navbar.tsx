import { MainNav } from '@/components/admin/main-nav'
import { AdminMobileNav } from '@/components/admin/mobile-nav'
import { ThemeToggle } from '@/components/admin/theme-toggle'
import { ExternalLink, Store } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

import { LogoutButton } from './logout-button'

/* Same geometry as the admin content container so the chrome and the page
   share one vertical rhythm. */
const container =
   'mx-auto w-full max-w-400 px-4 sm:px-6 md:px-10 lg:px-14 xl:px-20 2xl:px-24'

export default function Navbar() {
   const t = useTranslations('adminNav')

   return (
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-xl">
         <div
            className={`flex h-14 items-center justify-between gap-2 ${container}`}
         >
            <Link
               href="/admin"
               className="group flex shrink-0 items-center gap-2.5"
               aria-label={t('panelTitle')}
            >
               <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground transition-transform group-hover:scale-105">
                  <Store className="h-4.5 w-4.5" aria-hidden />
               </span>
               <span className="hidden flex-col leading-tight sm:flex">
                  <span className="text-xs font-extrabold tracking-normal">
                     {t('panelTitle')}
                  </span>
                  <span className="text-2xs font-medium text-muted-foreground">
                     {t('panelSubtitle')}
                  </span>
               </span>
            </Link>
            <div className="flex shrink-0 items-center gap-1.5">
               <Link
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('viewSiteAria')}
                  className="hidden h-8 items-center gap-1.5 rounded-lg px-2.5 text-2xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
               >
                  {t('viewSite')}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
               </Link>
               <ThemeToggle />
               <LogoutButton />
               <AdminMobileNav />
            </div>
         </div>
         <div
            className={`hidden h-11 items-center border-t border-border/60 lg:flex ${container}`}
         >
            <MainNav />
         </div>
      </header>
   )
}
