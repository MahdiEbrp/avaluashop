'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import type { OptionAxisDraft } from '@/lib/product-wizard'
import { Plus, Trash, XIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'

import {
   withAddedAxisValue,
   withoutAxis,
   withoutAxisValue,
   withAxisTitle,
   withAxisValue,
} from './lib/attribute-form-logic'

interface VariantAxesProps {
   axes: OptionAxisDraft[]
   disabled: boolean
   onChange: (next: OptionAxisDraft[]) => void
}

/**
 * The variant axes: «رنگ: مشکی، سفید» and «سایز: S، M».
 *
 * An axis is what makes a product multi-SKU — every combination of its values
 * becomes a purchasable row. That is why this lives on the «تنوع‌ها» step and
 * not on «مشخصات»: adding an axis after filling prices regenerates the matrix,
 * and the admin should be looking at the matrix when it happens.
 *
 * Each axis is its own card with the title and its values as removable chips;
 * the edits themselves are pure functions in `lib/attribute-form-logic`, so
 * they are tested without rendering this.
 */
export function VariantAxes({
   axes,
   disabled,
   onChange,
}: Readonly<VariantAxesProps>) {
   const t = useTranslations('adminProducts')

   return (
      <>
         {axes.map((axis, axisIndex) => (
            <div
               key={axisIndex}
               className="space-y-2 rounded-lg border border-border p-3"
            >
               <div className="flex items-center gap-2">
                  <Input
                     aria-label={t('axisTitlePlaceholder')}
                     disabled={disabled}
                     className="max-w-60"
                     placeholder={t('axisTitlePlaceholder')}
                     value={axis.title}
                     onChange={(event) => {
                        onChange(
                           withAxisTitle(axes, axisIndex, event.target.value)
                        )
                     }}
                  />
                  <Button
                     type="button"
                     variant="ghost"
                     size="sm"
                     aria-label={t('removeAxis')}
                     disabled={disabled}
                     onClick={() => {
                        onChange(withoutAxis(axes, axisIndex))
                     }}
                  >
                     <Trash className="h-4 w-4" />
                  </Button>
               </div>
               <div className="flex flex-wrap items-center gap-1.5">
                  {axis.values.map((value, valueIndex) => (
                     <span
                        key={valueIndex}
                        className="flex items-center gap-1 rounded-full border border-border py-0.5 pe-1 ps-2"
                     >
                        <Input
                           aria-label={t('axisValuePlaceholder')}
                           disabled={disabled}
                           className="h-6 w-24 border-none p-0 text-xs shadow-none focus-visible:ring-0"
                           value={value.value}
                           onChange={(event) => {
                              onChange(
                                 withAxisValue(
                                    axes,
                                    axisIndex,
                                    valueIndex,
                                    event.target.value
                                 )
                              )
                           }}
                        />
                        <button
                           type="button"
                           aria-label={t('removeAxisValue')}
                           disabled={disabled}
                           className="rounded-full p-0.5 text-muted-foreground transition hover:text-destructive"
                           onClick={() => {
                              onChange(
                                 withoutAxisValue(axes, axisIndex, valueIndex)
                              )
                           }}
                        >
                           <XIcon className="h-3.5 w-3.5" />
                        </button>
                     </span>
                  ))}
                  <Button
                     type="button"
                     variant="outline"
                     size="sm"
                     disabled={disabled}
                     onClick={() => {
                        onChange(withAddedAxisValue(axes, axisIndex))
                     }}
                  >
                     {t('addAxisValue')}
                  </Button>
               </div>
            </div>
         ))}

         <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => {
               onChange([...axes, { title: '', values: [{ value: '' }] }])
            }}
         >
            <Plus className="h-4 w-4" />
            {t('addAxis')}
         </Button>
      </>
   )
}
