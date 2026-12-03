'use client'

import {
   FormControl,
   FormDescription,
   FormField,
   FormItem,
   FormLabel,
   FormMessage,
} from '@/components/admin/ui/form'
import { Input } from '@/components/admin/ui/input'
import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import type { Brand } from '@/generated/prisma/client'
import { useTranslations } from 'next-intl'
import type { UseFormReturn } from 'react-hook-form'

import type { ProductFormValues } from '../wizard-schema'

interface StepBasicProps {
   form: UseFormReturn<ProductFormValues>
   brands: Brand[]
   disabled: boolean
}

export function StepBasic({ form, brands, disabled }: Readonly<StepBasicProps>) {
   const t = useTranslations('adminProducts')

   return (
      <div className="grid gap-6 md:grid-cols-2">
         <FormField
            control={form.control}
            name="title"
            render={({ field }) => (
               <FormItem>
                  <FormLabel>{t('nameLabel')}</FormLabel>
                  <FormControl>
                     <Input
                        disabled={disabled}
                        placeholder={t('colTitle')}
                        {...field}
                     />
                  </FormControl>
                  <FormMessage />
               </FormItem>
            )}
         />
         <FormField
            control={form.control}
            name="brandId"
            render={({ field }) => (
               <FormItem>
                  <FormLabel>{t('brandLabel')}</FormLabel>
                  <Select
                     disabled={disabled}
                     onValueChange={field.onChange}
                     value={field.value}
                  >
                     <FormControl>
                        <SelectTrigger>
                           <SelectValue placeholder={t('selectBrand')} />
                        </SelectTrigger>
                     </FormControl>
                     <SelectContent>
                        {brands.map((brand) => (
                           <SelectItem key={brand.id} value={brand.id}>
                              {brand.title}
                           </SelectItem>
                        ))}
                     </SelectContent>
                  </Select>
                  <FormMessage />
               </FormItem>
            )}
         />
         <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
               <FormItem className="md:col-span-2">
                  <FormLabel>{t('descriptionLabel')}</FormLabel>
                  <FormControl>
                     <Input
                        disabled={disabled}
                        placeholder={t('descriptionPlaceholder')}
                        {...field}
                        value={field.value ?? ''}
                     />
                  </FormControl>
                  <FormMessage />
               </FormItem>
            )}
         />
         <FormField
            control={form.control}
            name="keywords"
            render={({ field }) => (
               <FormItem className="md:col-span-2">
                  <FormLabel>{t('keywordsLabel')}</FormLabel>
                  <FormControl>
                     <Input
                        disabled={disabled}
                        placeholder={t('keywordsPlaceholder')}
                        {...field}
                     />
                  </FormControl>
                  <FormDescription>{t('keywordsHint')}</FormDescription>
                  <FormMessage />
               </FormItem>
            )}
         />
      </div>
   )
}
