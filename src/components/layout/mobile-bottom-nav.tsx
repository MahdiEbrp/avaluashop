'use client'

import { cn } from '@/lib/utils'
import { CartContextProvider, useCartContext } from '@/state/Cart'
import { buildMiniCart } from '@/lib/mini-cart'
import { useMobileMenu } from '@/state/MobileMenu'
import { HomeIcon, LayoutGridIcon, ShoppingBasketIcon, CircleUserRoundIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const faCount = new Intl.NumberFormat('fa-IR')

/**
 * Fixed bottom navigation for <lg screens: خانه / دسته‌بندی / سبد / حساب من.
 * Hides itself on the PDP (which carries its own sticky buy bar). Honors the
 * iOS safe area.
 */
export function MobileBottomNav() {
   return (
      <CartContextProvider>
         <MobileBottomNavInner />
      </CartContextProvider>
   )
}

function MobileBottomNavInner() {
   const t = useTranslations('mobileBottomNav')
   const pathname = usePathname()
   const { toggle } = useMobileMenu()
   const { cart } = useCartContext()
   const itemsCount = buildMiniCart(cart?.items ?? []).itemsCount

   /* The PDP owns the bottom edge with its sticky buy bar. */
   const isProductPage = /^\/products\/[^/]+/.test(pathname ?? '')
   if (isProductPage) return null

   const itemClass = (active: boolean) =>
      cn(
         'flex h-full flex-1 flex-col items-center justify-center gap-0.5 text-[9px] font-medium transition-colors',
         active ? 'text-digikala' : 'text-muted-foreground'
      )

   return (
      <nav
         aria-label={t('aria')}
         className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
         <div className="mx-auto grid h-14 max-w-lg grid-cols-4">
            <Link href="/" className={itemClass(pathname === '/')} aria-current={pathname === '/' ? 'page' : undefined}>
               <HomeIcon className="h-5 w-5" aria-hidden="true" />
               {t('home')}
            </Link>
            <button
               type="button"
               className={itemClass(false)}
               onClick={toggle}
               aria-label={t('categories')}
            >
               <LayoutGridIcon className="h-5 w-5" aria-hidden="true" />
               {t('categories')}
            </button>
            <Link
               href="/cart"
               className={cn(itemClass(pathname === '/cart'), 'relative')}
               aria-label={t('cart')}
               aria-current={pathname === '/cart' ? 'page' : undefined}
            >
               <span className="relative">
                  <ShoppingBasketIcon className="h-5 w-5" aria-hidden="true" />
                  {itemsCount > 0 ? (
                     <span className="absolute -end-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-digikala px-1 text-[9px] font-black tabular-nums leading-none text-white">
                        {faCount.format(itemsCount)}
                     </span>
                  ) : null}
               </span>
               {t('cart')}
            </Link>
            <Link
               href="/profile"
               className={itemClass(pathname?.startsWith('/profile') ?? false)}
               aria-current={pathname?.startsWith('/profile') ? 'page' : undefined}
            >
               <CircleUserRoundIcon className="h-5 w-5" aria-hidden="true" />
               {t('account')}
            </Link>
         </div>
      </nav>
   )
}
