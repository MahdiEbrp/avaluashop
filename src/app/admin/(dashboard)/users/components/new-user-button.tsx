'use client'
import { Button } from '@/components/admin/ui/button'
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PlusIcon, ShieldCheckIcon, UserRoundIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

/**
 * «کاربر جدید» with a choice of what kind.
 *
 * Two entry points, not one wizard with a branch in the middle. A customer is
 * created by filling a form — name, contact, address — and signing in by OTP. A
 * new administrator is *invited*: the operator never chooses a password, and
 * the account gets a 30-minute link. Those are different enough tasks that a
 * shared three-step form would spend its first step asking which of them you
 * meant, which is what the menu already does.
 *
 * The menu item is hidden, not disabled, when the reader lacks the permission:
 * an operator who cannot invite administrators should not be told the option
 * exists.
 */
export function NewUserButton({ canCreateAdmin }: Readonly<{ canCreateAdmin: boolean }>) {
   const t = useTranslations('adminUsers')

   return (
      <DropdownMenu>
         <DropdownMenuTrigger asChild>
            <Button size="sm">
               <PlusIcon className="me-2 size-4" />
               {t('newUser')}
            </Button>
         </DropdownMenuTrigger>
         <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem asChild>
               <Link href="/admin/users/new">
                  <UserRoundIcon className="size-4" />
                  {t('newCustomer')}
               </Link>
            </DropdownMenuItem>
            {canCreateAdmin ? (
               <DropdownMenuItem asChild>
                  <Link href="/admin/users/owners/new">
                     <ShieldCheckIcon className="size-4" />
                     {t('newAdmin')}
                  </Link>
               </DropdownMenuItem>
            ) : null}
         </DropdownMenuContent>
      </DropdownMenu>
   )
}
