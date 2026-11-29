'use client'

import { Button } from '@/components/ui/button'
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuGroup,
   DropdownMenuItem,
   DropdownMenuSeparator,
   DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
   CreditCardIcon,
   HeartIcon,
   ListOrderedIcon,
   LogOutIcon,
   MapPinIcon,
   ShoppingBasketIcon,
   UserIcon,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

async function logOut() {
   try {
      const response = await fetch('/api/auth/logout', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: '{}',
         cache: 'no-store',
      })
      if (response.status === 200) globalThis.location.reload()
   } catch (error) {
      console.error({ error })
   }
}

export function UserNav() {
   const t = useTranslations('storeNav')

   return (
      <DropdownMenu dir="rtl">
         <DropdownMenuTrigger asChild>
            <Button size="tile" variant="outline" aria-label={t('account')}>
               <UserIcon className="h-4 w-4" />
            </Button>
         </DropdownMenuTrigger>
         <DropdownMenuContent className="w-56" align="end" forceMount>
            <DropdownMenuGroup>
               <Link href="/profile/addresses">
                  <DropdownMenuItem className="flex gap-2">
                     <MapPinIcon className="me-2 h-4 w-4" />
                     {t('myAddresses')}
                  </DropdownMenuItem>
               </Link>
               <Link href="/profile/edit">
                  <DropdownMenuItem className="flex gap-2">
                     <UserIcon className="me-2 h-4 w-4" />
                     {t('editAccount')}
                  </DropdownMenuItem>
               </Link>
               <Link href="/profile/orders">
                  <DropdownMenuItem className="flex gap-2">
                     <ListOrderedIcon className="me-2 h-4 w-4" />
                     {t('myOrders')}
                  </DropdownMenuItem>
               </Link>
               <Link href="/profile/payments">
                  <DropdownMenuItem className="flex gap-2">
                     <CreditCardIcon className="me-2 h-4 w-4" />
                     {t('payments')}
                  </DropdownMenuItem>
               </Link>
               <DropdownMenuSeparator />
               <Link href="/cart">
                  <DropdownMenuItem className="flex gap-2">
                     <ShoppingBasketIcon className="me-2 h-4 w-4" />
                     {t('cart')}
                  </DropdownMenuItem>
               </Link>
               <Link href="/wishlist">
                  <DropdownMenuItem className="flex gap-2">
                     <HeartIcon className="me-2 h-4 w-4" />
                     {t('wishlist')}
                  </DropdownMenuItem>
               </Link>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
               className="flex gap-2"
               onClick={() => void logOut()}
            >
               <LogOutIcon className="me-2 h-4 w-4" />
               {t('logout')}
            </DropdownMenuItem>
         </DropdownMenuContent>
      </DropdownMenu>
   )
}
