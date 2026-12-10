'use client'

import { QuickCreateModal } from '@/components/admin/modals/quick-create-modal'
import { Button } from '@/components/admin/ui/button'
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
import { useState } from 'react'
import { toast } from 'react-hot-toast'
import type { UseFormReturn } from 'react-hook-form'

import type { ProductFormValues } from '../wizard-schema'

interface StepOrganizationProps {
   form: UseFormReturn<ProductFormValues>
   categories: Category[]
   disabled: boolean
   /** Lets the page refresh the category list after a quick-create. */
   onCategoryCreated?: () => void
}

export function StepOrganization({
   form,
   categories,
   disabled,
   onCategoryCreated,
}: Readonly<StepOrganizationProps>) {
   const t = useTranslations('adminProducts')
   const commonT = useTranslations('common')
   const [quickOpen, setQuickOpen] = useState(false)

   const createCategory = async (title: string): Promise<boolean> => {
      try {
         const response = await fetch('/api/admin/categories/quick-create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title }),
            cache: 'no-store',
         })
         if (!response.ok) {
            toast.error(commonT('genericError'))
            return false
         }
         const category = (await response.json()) as { id: string }
         const current = form.getValues('categoryIds')
         form.setValue(
            'categoryIds',
            [...new Set([...current, category.id])],
            { shouldDirty: true }
         )
         toast.success(t('categoryCreatedToast'))
         onCategoryCreated?.()
         return true
      } catch {
         toast.error(commonT('genericError'))
         return false
      }
   }

   return (
      <div className="space-y-3">
      <div className="flex justify-end">
         <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => {
               setQuickOpen(true)
            }}
         >
            {t('quickCreateCategory')}
         </Button>
      </div>
      <QuickCreateModal
         title={t('quickCreateCategory')}
         description={t('quickCreateCategoryDesc')}
         isOpen={quickOpen}
         onClose={() => {
            setQuickOpen(false)
         }}
         onSubmit={createCategory}
      />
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
                                 /* The wrapping `<label>` names the control
                                    for a sighted user, but a Radix checkbox is
                                    a `button` with `role="checkbox"`, not an
                                    input a label can point at — so assistive
                                    tech (and `getByRole('checkbox', {name})`)
                                    needs the name stated outright. */
                                 aria-label={category.title}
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
      </div>
   )
}
