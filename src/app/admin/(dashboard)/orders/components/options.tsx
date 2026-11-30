'use client'

import { Button } from '@/components/admin/ui/button'
import {
   Command,
   CommandEmpty,
   CommandGroup,
   CommandInput,
   CommandItem,
} from '@/components/admin/ui/command'
import { Label } from '@/components/admin/ui/label'
import {
   Popover,
   PopoverContent,
   PopoverTrigger,
} from '@/components/admin/ui/popover'
import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import { Switch } from '@/components/admin/ui/switch'
import { useSyncedState } from '@/hooks/use-synced-state'
import { slugify } from '@/lib/slugify'
import { cn, isVariableValid } from '@/lib/utils'
import { Check, ChevronsUpDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import React from 'react'

interface NamedOption {
   id: string
   title: string
}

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

export function CategoriesCombobox({
   categories,
   initialCategory,
}: Readonly<{
   categories: NamedOption[]
   initialCategory?: string | null
}>) {
   const t = useTranslations('adminOrders')
   const router = useRouter()
   const pathname = usePathname()
   const searchParams = useSearchParams()

   const [open, setOpen] = React.useState(false)
   const [value, setValue] = useSyncedState<string>(initialCategory ?? '')

   function getCategoryTitle() {
      for (const category of categories) {
         if (slugify(category.title) === slugify(value)) return category.title
      }
   }

   return (
      <Popover open={open} onOpenChange={setOpen}>
         <PopoverTrigger asChild>
            <Button
               variant="outline"
               role="combobox"
               aria-expanded={open}
               className="w-full justify-between"
            >
               {value ? getCategoryTitle() : t('selectCategoryPlaceholder')}
               <ChevronsUpDown className="ms-2 h-4 shrink-0 opacity-50" />
            </Button>
         </PopoverTrigger>
         <PopoverContent className="w-full p-0">
            <Command>
               <CommandInput placeholder={t('searchCategoryPlaceholder')} />
               <CommandEmpty>{t('noCategoryFound')}</CommandEmpty>
               <CommandGroup>
                  {categories.map((category) => (
                     <CommandItem
                        key={category.title}
                        onSelect={(currentValue) => {
                           const current = new URLSearchParams([
                              ...searchParams.entries(),
                           ])

                           if (currentValue === value) {
                              current.delete('category')
                              setValue('')
                           } else {
                              current.set('category', currentValue)
                              setValue(currentValue)
                           }

                           const search = current.toString()
                           const query = search ? `?${search}` : ''

                           router.replace(`${pathname}${query}`, {
                              scroll: false,
                           })

                           setOpen(false)
                        }}
                     >
                        <Check
                           className={cn(
                              'me-2 h-4 w-4',
                              value === category.title
                                 ? 'opacity-100'
                                 : 'opacity-0'
                           )}
                        />
                        {category.title}
                     </CommandItem>
                  ))}
               </CommandGroup>
            </Command>
         </PopoverContent>
      </Popover>
   )
}

export function BrandCombobox({
   brands,
   initialBrand,
}: Readonly<{
   brands: NamedOption[]
   initialBrand?: string | null
}>) {
   const t = useTranslations('adminOrders')
   const router = useRouter()
   const pathname = usePathname()
   const searchParams = useSearchParams()

   const [open, setOpen] = React.useState(false)
   const [value, setValue] = useSyncedState<string>(initialBrand ?? '')

   function getBrandTitle() {
      for (const brand of brands) {
         if (slugify(brand.title) === slugify(value)) return brand.title
      }
   }

   return (
      <Popover open={open} onOpenChange={setOpen}>
         <PopoverTrigger asChild>
            <Button
               variant="outline"
               role="combobox"
               aria-expanded={open}
               className="w-full justify-between"
            >
               {value ? getBrandTitle() : t('selectBrandPlaceholder')}
               <ChevronsUpDown className="ms-2 h-4 shrink-0 opacity-50" />
            </Button>
         </PopoverTrigger>
         <PopoverContent className="w-full p-0">
            <Command>
               <CommandInput placeholder={t('searchBrandPlaceholder')} />
               <CommandEmpty>{t('noBrandFound')}</CommandEmpty>
               <CommandGroup>
                  {brands.map((brand) => (
                     <CommandItem
                        key={brand.title}
                        onSelect={(currentValue) => {
                           const current = new URLSearchParams([
                              ...searchParams.entries(),
                           ])

                           if (currentValue === value) {
                              current.delete('brand')
                              setValue('')
                           } else {
                              current.set('brand', currentValue)
                              setValue(currentValue)
                           }

                           const search = current.toString()
                           const query = search ? `?${search}` : ''

                           router.replace(`${pathname}${query}`, {
                              scroll: false,
                           })

                           setOpen(false)
                        }}
                     >
                        <Check
                           className={cn(
                              'me-2 h-4',
                              value === brand.title
                                 ? 'opacity-100'
                                 : 'opacity-0'
                           )}
                        />
                        {brand.title}
                     </CommandItem>
                  ))}
               </CommandGroup>
            </Command>
         </PopoverContent>
      </Popover>
   )
}

export function AvailableToggle({
   initialData,
}: Readonly<{ initialData?: string | null }>) {
   const t = useTranslations('adminOrders')
   const router = useRouter()
   const pathname = usePathname()
   const searchParams = useSearchParams()
   const [value, setValue] = useSyncedState<boolean>(initialData === 'true')

   return (
      <div className="flex w-full border rounded-md items-center space-x-2">
         <div className="mx-auto flex gap-2 items-center">
            <Switch
               checked={value}
               onCheckedChange={(currentValue: boolean) => {
                  const current = new URLSearchParams([
                     ...searchParams.entries(),
                  ])

                  current.set('isAvailable', String(currentValue))
                  setValue(currentValue)

                  const search = current.toString()
                  // `params.set` above guarantees a non-empty string, so the
                  // empty-query arm can never be taken.
                  /* v8 ignore next */
                  const query = search ? `?${search}` : ''

                  router.replace(`${pathname}${query}`, {
                     scroll: false,
                  })
               }}
               id="available"
            />
            <Label htmlFor="available">{t('availableOnly')}</Label>
         </div>
      </div>
   )
}
