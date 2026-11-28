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
import Link from 'next/link'
import React from 'react'

export function UserCombobox({ initialValue }) {
   const [value] = useSyncedState<string>(initialValue)

   const categories = [
      {
         title: 'نشانی‌ها',
         description: 'مشاهده نشانی‌های ثبت‌شده.',
         value: '/profile/addresses',
      },
      {
         title: 'ویرایش پروفایل',
         description: 'ویرایش اطلاعات حساب کاربری.',
         value: '/profile/edit',
      },
      {
         title: 'سفارش‌ها',
         description: 'مشاهده سفارش‌های ثبت‌شده.',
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
            {categories.map(({ title, value }) => (
               <Link href={value} key={title}>
                  <DropdownMenuItem>{title}</DropdownMenuItem>
               </Link>
            ))}
         </DropdownMenuContent>
      </DropdownMenu>
   )
}
