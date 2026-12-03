'use client'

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
import ImageUpload from '@/components/admin/ui/image-upload'
import { Input } from '@/components/admin/ui/input'
import messages from '@/message/fa.json'
import { cn } from '@/lib/utils'
import { createTranslator } from 'next-intl'
import Image from 'next/image'
import { useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'

import type { BannerFormValues } from './banner-form-schema'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminBanners',
})

export interface BannerCategoryOption {
   id: string
   title: string
   parentId: string | null
}

type PreviewMode = 'mobile' | 'desktop' | 'wide'

interface BannerFormFieldsProps {
   form: UseFormReturn<BannerFormValues>
   categories: BannerCategoryOption[]
   disabled: boolean
}

export function BannerFormFields({
   form,
   categories,
   disabled,
}: Readonly<BannerFormFieldsProps>) {
   const [previewMode, setPreviewMode] = useState<PreviewMode>('desktop')
   const [image, mobileImage] = [form.watch('image'), form.watch('mobileImage')]
   /* An empty mobile image falls back to the desktop one (as the field's
      description promises), so this follows truthiness, not nullishness. */
   const previewSrc = previewMode === 'mobile' ? mobileImage || image : image

   return (
      <div className="grid gap-6 lg:grid-cols-5">
         <div className="space-y-6 lg:col-span-3">
            <FormField
               control={form.control}
               name="label"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>{t('labelLabel')}</FormLabel>
                     <FormControl>
                        <Input
                           disabled={disabled}
                           placeholder={t('labelPlaceholder')}
                           {...field}
                        />
                     </FormControl>
                     <FormMessage />
                  </FormItem>
               )}
            />

            <FormField
               control={form.control}
               name="image"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>{t('desktopImageLabel')}</FormLabel>
                     <FormControl>
                        <ImageUpload
                           value={field.value ? [field.value] : []}
                           disabled={disabled}
                           onChange={(url) => {
                              field.onChange(url)
                           }}
                           onRemove={() => {
                              field.onChange('')
                           }}
                        />
                     </FormControl>
                     <FormMessage />
                  </FormItem>
               )}
            />

            <FormField
               control={form.control}
               name="mobileImage"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>{t('mobileImageLabel')}</FormLabel>
                     <FormControl>
                        <ImageUpload
                           value={field.value ? [field.value] : []}
                           disabled={disabled}
                           onChange={(url) => {
                              field.onChange(url)
                           }}
                           onRemove={() => {
                              field.onChange('')
                           }}
                        />
                     </FormControl>
                     <FormDescription>{t('mobileImageDesc')}</FormDescription>
                     <FormMessage />
                  </FormItem>
               )}
            />

            <div className="grid gap-6 md:grid-cols-2">
               <FormField
                  control={form.control}
                  name="linkUrl"
                  render={({ field }) => (
                     <FormItem>
                        <FormLabel>{t('linkUrlLabel')}</FormLabel>
                        <FormControl>
                           <Input
                              disabled={disabled}
                              dir="ltr"
                              inputMode="url"
                              placeholder={t('linkUrlPlaceholder')}
                              {...field}
                              value={field.value ?? ''}
                           />
                        </FormControl>
                        <FormDescription>{t('linkUrlDesc')}</FormDescription>
                        <FormMessage />
                     </FormItem>
                  )}
               />
               <FormField
                  control={form.control}
                  name="sortOrder"
                  render={({ field }) => (
                     <FormItem>
                        <FormLabel>{t('sortOrderLabel')}</FormLabel>
                        <FormControl>
                           <Input
                              type="number"
                              disabled={disabled}
                              {...field}
                           />
                        </FormControl>
                        <FormDescription>{t('sortOrderDesc')}</FormDescription>
                        <FormMessage />
                     </FormItem>
                  )}
               />
            </div>

            <FormField
               control={form.control}
               name="categoryIds"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>{t('categoriesLabel')}</FormLabel>
                     <FormDescription>{t('categoriesDesc')}</FormDescription>
                     <FormControl>
                        <fieldset
                           disabled={disabled}
                           className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-border p-3 sm:grid-cols-2"
                        >
                           {categories.map((category) => {
                              const checked = field.value.includes(category.id)
                              return (
                                 <label
                                    key={category.id}
                                    className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 transition hover:bg-secondary"
                                 >
                                    <Checkbox
                                       checked={checked}
                                       onCheckedChange={(next) => {
                                          field.onChange(
                                             next === true
                                                ? [...field.value, category.id]
                                                : field.value.filter(
                                                     (id) => id !== category.id
                                                  )
                                          )
                                       }}
                                    />
                                    <span className="text-xs">
                                       {category.parentId ? '· ' : ''}
                                       {category.title}
                                    </span>
                                 </label>
                              )
                           })}
                        </fieldset>
                     </FormControl>
                     <FormMessage />
                  </FormItem>
               )}
            />

            <FormField
               control={form.control}
               name="isActive"
               render={({ field }) => (
                  <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                     <FormControl>
                        <Checkbox
                           checked={field.value}
                           onCheckedChange={field.onChange}
                        />
                     </FormControl>
                     <div className="space-y-1 leading-none">
                        <FormLabel>{t('isActiveLabel')}</FormLabel>
                        <FormDescription>{t('isActiveDesc')}</FormDescription>
                     </div>
                  </FormItem>
               )}
            />
         </div>

         <div className="space-y-3 lg:col-span-2">
            <div
               role="tablist"
               aria-label={t('previewLabel')}
               className="flex items-center gap-1 rounded-lg border border-border p-1"
            >
               {(
                  [
                     ['mobile', 'previewMobile'],
                     ['desktop', 'previewDesktop'],
                     ['wide', 'previewWide'],
                  ] as const
               ).map(([mode, key]) => (
                  <Button
                     key={mode}
                     type="button"
                     size="sm"
                     role="tab"
                     aria-selected={previewMode === mode}
                     variant={previewMode === mode ? 'default' : 'ghost'}
                     className="flex-1"
                     onClick={() => {
                        setPreviewMode(mode)
                     }}
                  >
                     {t(key)}
                  </Button>
               ))}
            </div>
            <div
               className={cn(
                  'mx-auto overflow-hidden rounded-xl border border-border bg-secondary',
                  previewMode === 'mobile' && 'max-w-80',
                  previewMode === 'desktop' && 'max-w-160',
                  previewMode === 'wide' && 'max-w-225'
               )}
            >
               <div className="relative h-32 w-full">
                  {previewSrc ? (
                     <Image
                        src={previewSrc}
                        alt=""
                        fill
                        sizes="(max-width: 640px) 320px, 640px"
                        className="object-cover"
                     />
                  ) : (
                     <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                        {t('previewEmpty')}
                     </div>
                  )}
               </div>
            </div>
            <p className="text-center text-2xs text-muted-foreground">
               {t('previewHint')}
            </p>
         </div>
      </div>
   )
}
