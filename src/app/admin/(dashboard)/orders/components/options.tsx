'use client'

import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import { useSyncedState } from '@/hooks/use-synced-state'
import { isVariableValid } from '@/lib/utils'
import { useTranslations } from 'next-intl'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

export function SortBy({
   initialData,
}: Readonly<{ initialData?: string | null }>) {
   const t = useTranslations('adminOrders')
   const router = useRouter()
   const pathname = usePathname()
   const searchParams = useSearchParams()

   const [value, setValue] = useSyncedState<string>(
      isVariableValid(initialData) ? initialData : 'featured'
   )

   return (
      <Select
         onValueChange={(currentValue) => {
            const current = new URLSearchParams([...searchParams.entries()])

            if (currentValue === value) {
               current.delete('sort')
               setValue('')
            } else {
               current.set('sort', currentValue)
               setValue(currentValue)
            }

            const search = current.toString()
            const query = search ? `?${search}` : ''

            router.replace(`${pathname}${query}`, {
               scroll: false,
            })
         }}
      >
         <SelectTrigger className="w-full">
            <SelectValue placeholder={t('sortPlaceholder')} />
         </SelectTrigger>
         <SelectContent>
            <SelectItem value="newest">{t('sortNewest')}</SelectItem>
            <SelectItem value="highest_payable">{t('sortHighest')}</SelectItem>
            <SelectItem value="lowest_payable">{t('sortLowest')}</SelectItem>
         </SelectContent>
      </Select>
   )
}

