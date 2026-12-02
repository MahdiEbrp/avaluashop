import { MainNav } from '@/components/admin/main-nav'
import { AdminMobileNav } from '@/components/admin/mobile-nav'
import { ThemeToggle } from '@/components/admin/theme-toggle'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

import { LogoutButton } from './logout-button'

export default function Navbar() {
   const t = useTranslations('adminNav')

   return (
      <header className="relative border-b bg-background">
         <div className="flex h-16 items-center justify-between gap-2 px-5.5 md:px-16 lg:px-24 xl:px-32 2xl:px-48">
            <Link
               href="/"
               className="shrink-0 text-sm font-bold tracking-wider sm:text-base"
            >
               {t('panelTitle')}
            </Link>
            <div className="hidden lg:flex">
               <MainNav />
            </div>
            <div className="flex shrink-0 items-center gap-2">
               <ThemeToggle />
               <LogoutButton />
               <AdminMobileNav />
            </div>
         </div>
      </header>
   )
}
