'use client'

import { Button } from '@/components/ui/button'
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuGroup,
   DropdownMenuItem,
   DropdownMenuLabel,
   DropdownMenuSeparator,
   DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuthenticated } from '@/hooks/useAuthentication'
import config from '@/config/site'
import {
   ChevronDownIcon,
   HeartIcon,
   LogInIcon,
   LogOutIcon,
   MapPinIcon,
   ListOrderedIcon,
   CircleUserRoundIcon,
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

/**
 * Login button for guests; for members, an account popover with the real
 * destinations of this shop (orders / wishlist / addresses / logout).
 */
export function AuthButton() {
   const t = useTranslations('authButton')
   const { authenticated } = useAuthenticated()

   if (!authenticated) {
      return (
         <Link href="/login" aria-label={t('loginRegister')}>
            <Button variant="outline" className="h-10 gap-1.5 rounded-xl px-3 md:px-4">
               <LogInIcon className="h-5 w-5" aria-hidden="true" />
               <span className="hidden text-xs font-medium sm:inline">
                  {t('loginRegister')}
               </span>
            </Button>
         </Link>
      )
   }

   return (
      <DropdownMenu dir="rtl">
         <DropdownMenuTrigger asChild>
            <Button
               variant="outline"
               className="h-10 gap-1.5 rounded-xl px-3 md:px-4"
               aria-label={t('account')}
            >
               <CircleUserRoundIcon className="h-5 w-5" aria-hidden="true" />
               <span className="hidden text-xs font-medium sm:inline">
                  {t('account')}
               </span>
               <ChevronDownIcon className="hidden h-4 w-4 text-muted-foreground sm:inline" aria-hidden="true" />
            </Button>
         </DropdownMenuTrigger>
         <DropdownMenuContent className="w-60" align="end" sideOffset={8}>
            <DropdownMenuLabel className="text-[11px] text-muted-foreground">
               {config.name}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
               <Link href="/profile/orders">
                  <DropdownMenuItem className="flex cursor-pointer gap-2">
                     <ListOrderedIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                     {t('orders')}
                  </DropdownMenuItem>
               </Link>
               <Link href="/wishlist">
                  <DropdownMenuItem className="flex cursor-pointer gap-2">
                     <HeartIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                     {t('favorites')}
                  </DropdownMenuItem>
               </Link>
               <Link href="/profile/addresses">
                  <DropdownMenuItem className="flex cursor-pointer gap-2">
                     <MapPinIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                     {t('addresses')}
                  </DropdownMenuItem>
               </Link>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
               className="flex cursor-pointer gap-2 text-crimson focus:text-crimson"
               onSelect={() => {
                  void logOut()
               }}
            >
               <LogOutIcon className="h-4 w-4" aria-hidden="true" />
               {t('logout')}
            </DropdownMenuItem>
         </DropdownMenuContent>
      </DropdownMenu>
   )
}
