'use client'
import { Button } from '@/components/admin/ui/button'
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuSeparator,
   DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
   BanIcon,
   EyeIcon,
   MoreHorizontalIcon,
   SendIcon,
   ShieldCheckIcon,
   Trash2Icon,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

/**
 * What can be done to one row.
 *
 * The rule the checklist asked for is "hide, do not disable": an action an
 * operator cannot take is not shown at all. A greyed-out button invites a click
 * and then explains nothing; a missing one leaves the menu short and honest.
 * That means `actions` is computed on the server, where the role is known, and
 * this component renders only what it is given — it never decides for itself
 * whether something is allowed.
 *
 * The consequence is that two administrators looking at the same list see
 * different menus, and that is correct: the menu describes what *this* reader
 * may do, not what exists.
 */
export type UserRowAction =
   | 'view'
   | 'edit'
   | 'ban'
   | 'unban'
   | 'resend'
   | 'erase'

export function UserRowMenu({
   id,
   type,
   isBanned,
   actions,
}: Readonly<{
   id: string
   type: 'owner' | 'customer'
   isBanned: boolean
   actions: UserRowAction[]
}>) {
   const t = useTranslations('adminUsers')
   if (actions.length === 0) return null

   const detailHref =
      type === 'owner'
         ? `/admin/users/owners/${encodeURIComponent(id)}`
         : `/admin/users/${encodeURIComponent(id)}`

   return (
      <DropdownMenu>
         <DropdownMenuTrigger asChild>
            <Button
               variant="ghost"
               size="sm"
               className="size-8 p-0"
               aria-label={t('rowMenuLabel')}
            >
               <MoreHorizontalIcon className="size-4" />
            </Button>
         </DropdownMenuTrigger>
         <DropdownMenuContent align="end" className="w-48">
            {actions.includes('view') ? (
               <DropdownMenuItem asChild>
                  <Link href={detailHref}>
                     <EyeIcon className="size-4" />
                     {t('actionView')}
                  </Link>
               </DropdownMenuItem>
            ) : null}
            {actions.includes('edit') ? (
               <DropdownMenuItem asChild>
                  <Link href={`${detailHref}?tab=access`}>
                     <ShieldCheckIcon className="size-4" />
                     {t('actionEdit')}
                  </Link>
               </DropdownMenuItem>
            ) : null}
            {actions.includes('resend') ? (
               <DropdownMenuItem asChild>
                  <Link href={`${detailHref}?tab=security`}>
                     <SendIcon className="size-4" />
                     {t('actionResend')}
                  </Link>
               </DropdownMenuItem>
            ) : null}
            {actions.includes('erase') ? (
               <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                     <Link
                        href={`${detailHref}?tab=access&intent=erase`}
                        className="text-destructive"
                     >
                        <Trash2Icon className="size-4" />
                        {t('actionErase')}
                     </Link>
                  </DropdownMenuItem>
               </>
            ) : null}
            {actions.includes('ban') || actions.includes('unban') ? (
               <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                     <Link
                        href={`${detailHref}?tab=access&intent=${isBanned ? 'unban' : 'ban'}`}
                        className={
                           isBanned ? undefined : 'text-destructive'
                        }
                     >
                        <BanIcon className="size-4" />
                        {t(isBanned ? 'actionUnban' : 'actionBan')}
                     </Link>
                  </DropdownMenuItem>
               </>
            ) : null}
         </DropdownMenuContent>
      </DropdownMenu>
   )
}
