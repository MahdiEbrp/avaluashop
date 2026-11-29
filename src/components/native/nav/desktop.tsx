'use client'

import {
   NavigationMenu,
   NavigationMenuItem,
   NavigationMenuLink,
   NavigationMenuList,
} from '@/components/ui/navigation-menu'
import config from '@/config/site'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

export function MainNav() {
   return (
      <div className="hidden items-center gap-8 md:flex">
         <Link href="/" className="shrink-0 text-lg font-bold text-foreground">
            {config.name}
         </Link>
         <NavMenu />
      </div>
   )
}

export function NavMenu() {
   const t = useTranslations('storeNav')

   return (
      <NavigationMenu dir="rtl">
         <NavigationMenuList className="gap-1">
            <NavigationMenuItem>
               <NavigationMenuLink asChild variant="trigger">
                  <Link href="/products">{t('allAccessories')}</Link>
               </NavigationMenuLink>
            </NavigationMenuItem>
            <NavigationMenuItem>
               <NavigationMenuLink asChild variant="trigger">
                  <Link href="/about">{t('about')}</Link>
               </NavigationMenuLink>
            </NavigationMenuItem>
            <NavigationMenuItem>
               <NavigationMenuLink asChild variant="trigger">
                  <Link href="/contact">{t('contact')}</Link>
               </NavigationMenuLink>
            </NavigationMenuItem>
         </NavigationMenuList>
      </NavigationMenu>
   )
}
