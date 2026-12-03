'use client'

import { Checkbox } from '@/components/admin/ui/checkbox'
import {
   FormControl,
   FormDescription,
   FormField,
   FormItem,
   FormLabel,
   FormMessage,
} from '@/components/admin/ui/form'
import type { Category } from '@/generated/prisma/client'
import { useTranslations } from 'next-intl'
import type { UseFormReturn } from 'react-hook-form'

import type { ProductFormValues } from '../wizard-schema'

interface StepOrganizationProps {
   form: UseFormReturn<ProductFormValues>
   categories: Category[]
   disabled: boolean
}

export function StepOrganization({
   form,
   categories,
   disabled,
}: Readonly<StepOrganizationProps>) {
   const t = useTranslations('adminProducts')

   return (
      <FormField
         control={form.control}
         name="categoryIds"
         render={({ field }) => (
            <FormItem>
               <FormLabel>{t('categorySelectLabel')}</FormLabel>
               <FormDescription>{t('selectCategory')}</FormDescription>
               <FormControl>
                  <fieldset
                     disabled={disabled}
                     className="grid max-h-96 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-border p-3 sm:grid-cols-2 lg:grid-cols-3"
                  >
                     {categories.map((category) => {
                        const checked = field.value.includes(category.id)
                        return (
                           <label
                              key={category.id}
                              className="flex cursor-pointer items-center gap-2 rounded-md border border-transparent px-2 py-1.5 transition hover:border-border hover:bg-secondary"
                           >
                              <Checkbox
                                 checked={checked}
                                 onCheckedChange={(next) => {
                                    field.onChange(
                                       next === true
                                          ? [...field.value, category.id]
                                          : field.value.filter((id) => id !== category.id)
                                    )
                                 }}
                              />
                              <span className="text-sm">{category.title}</span>
                           </label>
                        )
                     })}
                  </fieldset>
               </FormControl>
               <FormMessage />
            </FormItem>
         )}
      />
   )
}
