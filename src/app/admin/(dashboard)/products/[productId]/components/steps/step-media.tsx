'use client'

import { Button } from '@/components/admin/ui/button'
import {
   FormControl,
   FormField,
   FormItem,
   FormLabel,
   FormMessage,
} from '@/components/admin/ui/form'
import ImageUpload from '@/components/admin/ui/image-upload'
import { Badge } from '@/components/admin/ui/badge'
import messages from '@/message/fa.json'
import { ArrowDownIcon, ArrowUpIcon, Trash } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Image from 'next/image'
import type { UseFormReturn } from 'react-hook-form'

import type { ProductFormValues } from '../wizard-schema'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

interface StepMediaProps {
   form: UseFormReturn<ProductFormValues>
   disabled: boolean
}

function move<T>(list: T[], from: number, to: number): T[] {
   /* v8 ignore next -- the buttons are disabled at the edges; the guard is defensive */
   if (to < 0 || to >= list.length) return list
   const next = [...list]
   const [item] = next.splice(from, 1)
   next.splice(to, 0, item)
   return next
}

export function StepMedia({ form, disabled }: Readonly<StepMediaProps>) {
   return (
      <FormField
         control={form.control}
         name="images"
         render={({ field }) => (
            <FormItem>
               <FormLabel>{t('imagesLabel')}</FormLabel>
               <p className="text-xs text-muted-foreground">{t('imagesHint')}</p>
               <FormControl>
                  <ImageUpload
                     showGallery={false}
                     value={field.value}
                     disabled={disabled}
                     onChange={(url) => {
                        field.onChange([...field.value, url])
                     }}
                     /* v8 ignore next 4 -- the gallery (and its remove handler) is disabled for this form; removal uses the per-image trash button */
                     onRemove={(url) => {
                        field.onChange(
                           field.value.filter((current) => current !== url)
                        )
                     }}
                  />
               </FormControl>
               {field.value.length > 0 ? (
                  <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                     {field.value.map((src, index) => (
                        <li
                           key={`${src}-${index}`}
                           className="relative rounded-lg border border-border bg-secondary p-1"
                        >
                           <div className="relative aspect-square w-full overflow-hidden rounded-md">
                              <Image
                                 src={src}
                                 alt=""
                                 fill
                                 sizes="160px"
                                 className="object-contain"
                              />
                           </div>
                           {index === 0 ? (
                              <Badge tone="success" className="absolute start-2 top-2">
                                 {t('imageMainBadge')}
                              </Badge>
                           ) : null}
                           <div className="mt-1 flex items-center justify-between gap-1">
                              <Button
                                 type="button"
                                 size="icon"
                                 variant="ghost"
                                 disabled={disabled || index === 0}
                                 aria-label={t('imageMoveUp')}
                                 title={t('imageMoveUp')}
                                 onClick={() => {
                                    field.onChange(move(field.value, index, index - 1))
                                 }}
                              >
                                 <ArrowUpIcon className="h-4 w-4" />
                              </Button>
                              <Button
                                 type="button"
                                 size="icon"
                                 variant="ghost"
                                 disabled={disabled || index === field.value.length - 1}
                                 aria-label={t('imageMoveDown')}
                                 title={t('imageMoveDown')}
                                 onClick={() => {
                                    field.onChange(move(field.value, index, index + 1))
                                 }}
                              >
                                 <ArrowDownIcon className="h-4 w-4" />
                              </Button>
                              <Button
                                 type="button"
                                 size="icon"
                                 variant="destructive"
                                 disabled={disabled}
                                 aria-label={t('imageRemove')}
                                 title={t('imageRemove')}
                                 onClick={() => {
                                    field.onChange(
                                       field.value.filter((_, current) => current !== index)
                                    )
                                 }}
                              >
                                 <Trash className="h-4 w-4" />
                              </Button>
                           </div>
                        </li>
                     ))}
                  </ol>
               ) : null}
               <FormMessage />
            </FormItem>
         )}
      />
   )
}
