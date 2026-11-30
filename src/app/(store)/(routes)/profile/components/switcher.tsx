'use client'

import { Button } from '@/components/ui/button'
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSyncedState } from '@/hooks/use-synced-state'
import { ChevronsUpDownIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import React from 'react'

export function UserCombobox({
   initialValue,
}: Readonly<{ initialValue: string }>) {
   const t = useTranslations('profile')
   const [value] = useSyncedState<string>(initialValue)

   const categories = [
      {
         title: t('switcherAddresses'),
         description: t('switcherAddressesDesc'),
         value: '/profile/addresses',
      },
      {
         title: t('switcherEdit'),
         description: t('switcherEditDesc'),
         value: '/profile/edit',
      },
      {
         title: t('switcherOrders'),
         description: t('switcherOrdersDesc'),
         value: '/profile/orders',
      },
   ]

   function getCategoryTitle() {
      for (const category of categories) {
         if (value.includes(category.value)) return category.title
      }
   }

   return (
      <DropdownMenu>
         <DropdownMenuTrigger>
            <Button variant="outline" className="flex gap-2">
               <p>{getCategoryTitle()}</p>
               <ChevronsUpDownIcon className="h-4" />
            </Button>
         </DropdownMenuTrigger>
         <DropdownMenuContent>
            {categories.map(({ title, value: href }) => (
               <Link href={href} key={title}>
                  <DropdownMenuItem>{title}</DropdownMenuItem>
               </Link>
            ))}
         </DropdownMenuContent>
      </DropdownMenu>
   )
}
