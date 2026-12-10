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
import { Input } from '@/components/admin/ui/input'
import { parseNumberInput } from '@/lib/attribute-inputs'
import { getPriceBreakdown } from '@/lib/price'
import { formatter } from '@/lib/utils'
import { useTranslations } from 'next-intl'
import type { UseFormReturn } from 'react-hook-form'

import type { ProductFormValues } from '../wizard-schema'

interface StepPricingProps {
   form: UseFormReturn<ProductFormValues>
   disabled: boolean
}

export function StepPricing({ form, disabled }: Readonly<StepPricingProps>) {
   const t = useTranslations('adminProducts')
   const price = form.watch('price') || 0
   const discount = form.watch('discount') || 0
   const stock = form.watch('stock') || 0
   const breakdown = getPriceBreakdown(price, Math.min(discount, price))

   return (
      <div className="space-y-6">
         <div className="grid gap-6 md:grid-cols-3">
            <FormField
               control={form.control}
               name="price"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>{t('priceLabel')}</FormLabel>
                     <FormControl>
                        <Input
                           /* Text, not `type="number"`: the number box throws
                              away Persian digits, so «۲۵۰۰۰۰» typed on a
                              Persian layout left the field empty. */
                           inputMode="decimal"
                           dir="ltr"
                           disabled={disabled}
                           placeholder={t('pricePlaceholder')}
                           {...field}
                           value={field.value ?? ''}
                           onChange={(event) => {
                              field.onChange(
                                 parseNumberInput(event.target.value) ?? 0
                              )
                           }}
                        />
                     </FormControl>
                     <FormMessage />
                  </FormItem>
               )}
            />
            <FormField
               control={form.control}
               name="discount"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>{t('discountLabel')}</FormLabel>
                     <FormControl>
                        <Input
                           /* Text, not `type="number"`: the number box throws
                              away Persian digits, so «۲۵۰۰۰۰» typed on a
                              Persian layout left the field empty. */
                           inputMode="decimal"
                           dir="ltr"
                           disabled={disabled}
                           placeholder={t('zeroPlaceholder')}
                           {...field}
                           value={field.value ?? ''}
                           onChange={(event) => {
                              field.onChange(
                                 parseNumberInput(event.target.value) ?? 0
                              )
                           }}
                        />
                     </FormControl>
                     <FormMessage />
                  </FormItem>
               )}
            />
            <FormField
               control={form.control}
               name="stock"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>{t('stockLabel')}</FormLabel>
                     <FormControl>
                        <Input
                           /* Text, not `type="number"`: the number box throws
                              away Persian digits, so «۲۵۰۰۰۰» typed on a
                              Persian layout left the field empty. */
                           inputMode="decimal"
                           dir="ltr"
                           disabled={disabled}
                           placeholder={t('stockPlaceholder')}
                           {...field}
                           value={field.value ?? ''}
                           onChange={(event) => {
                              field.onChange(
                                 parseNumberInput(event.target.value) ?? 0
                              )
                           }}
                        />
                     </FormControl>
                     <FormMessage />
                  </FormItem>
               )}
            />
         </div>

         <dl
            aria-live="polite"
            className="grid gap-3 rounded-xl border border-border bg-secondary/50 p-4 sm:grid-cols-3"
         >
            <div>
               <dt className="text-2xs text-muted-foreground">
                  {t('finalPriceLabel')}
               </dt>
               <dd className="mt-0.5 text-lg font-bold tabular-nums">
                  {t('finalPriceToman', {
                     amount: formatter.number(breakdown.finalPrice),
                  })}
               </dd>
            </div>
            <div>
               <dt className="text-2xs text-muted-foreground">
                  {t('savingsLabel')}
               </dt>
               <dd className="mt-0.5 text-lg font-bold tabular-nums text-digikala">
                  {t('savingsToman', {
                     amount: formatter.number(breakdown.discount),
                  })}
               </dd>
            </div>
            <div>
               <dt className="text-2xs text-muted-foreground">
                  {t('stockStatus')}
               </dt>
               <dd className="mt-0.5 text-lg font-bold">
                  {stock > 0 ? t('stockStatusInStock') : t('stockStatusOut')}
               </dd>
            </div>
         </dl>

         <div className="grid gap-4 md:grid-cols-3">
            <FormField
               control={form.control}
               name="isFeatured"
               render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3 rounded-md border p-4">
                     <FormControl>
                        <Checkbox
                           checked={field.value}
                           disabled={disabled}
                           onCheckedChange={field.onChange}
                        />
                     </FormControl>
                     <div className="space-y-1 leading-none">
                        <FormLabel>{t('featuredLabel')}</FormLabel>
                        <FormDescription>{t('featuredDesc')}</FormDescription>
                     </div>
                  </FormItem>
               )}
            />
            <FormField
               control={form.control}
               name="isFastDelivery"
               render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3 rounded-md border p-4">
                     <FormControl>
                        <Checkbox
                           checked={field.value}
                           disabled={disabled}
                           onCheckedChange={field.onChange}
                        />
                     </FormControl>
                     <div className="space-y-1 leading-none">
                        <FormLabel>{t('fastDeliveryLabel')}</FormLabel>
                        <FormDescription>
                           {t('fastDeliveryDesc')}
                        </FormDescription>
                     </div>
                  </FormItem>
               )}
            />
            <FormField
               control={form.control}
               name="isPhysical"
               render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3 rounded-md border p-4">
                     <FormControl>
                        <Checkbox
                           checked={field.value}
                           disabled={disabled}
                           onCheckedChange={field.onChange}
                        />
                     </FormControl>
                     <div className="space-y-1 leading-none">
                        <FormLabel>{t('physicalLabel')}</FormLabel>
                        <FormDescription>{t('physicalDesc')}</FormDescription>
                     </div>
                  </FormItem>
               )}
            />
         </div>
      </div>
   )
}
