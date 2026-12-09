'use client'

import { Checkbox } from '@/components/admin/ui/checkbox'
import { Input } from '@/components/admin/ui/input'

import { useTranslations } from 'next-intl'

import { numberOrUndefined } from './attribute-fields'

/** One editable variant row, structurally matching the wizard schema. */
export interface VariantRowDraft {
   id?: string | null
   values: string[]
   sku?: string | null
   price?: number | null
   discount?: number | null
   stock?: number
   isAvailable?: boolean
   image?: string | null
}

interface VariantMatrixProps {
   rows: VariantRowDraft[]
   axisCount: number
   capExceeded: boolean
   disabled: boolean
   onPatch: (index: number, patch: Partial<VariantRowDraft>) => void
}

/**
 * Price, stock, SKU and image for every combination of the axes.
 *
 * The four empty states are ordered by what the admin can act on: exceeding
 * the cap is an error they caused and can undo; no axes and no combinations
 * are both «nothing to configure yet» but with different next steps. Showing
 * an empty table in either case would look like a rendering bug.
 */
export function VariantMatrix({
   rows,
   axisCount,
   capExceeded,
   disabled,
   onPatch,
}: Readonly<VariantMatrixProps>) {
   const t = useTranslations('adminProducts')

   if (capExceeded) {
      return (
         <p role="alert" className="text-sm text-destructive">
            {t('variantCapExceeded')}
         </p>
      )
   }

   if (axisCount === 0) {
      return (
         <p className="text-sm text-muted-foreground">{t('variantNoAxes')}</p>
      )
   }

   if (rows.length === 0) {
      return (
         <p className="text-sm text-muted-foreground">
            {t('variantNoCombinations')}
         </p>
      )
   }

   return (
      <div className="overflow-x-auto">
         <table className="w-full text-sm">
            <thead>
               <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-2 text-start font-medium">
                     {t('variantCombinationLabel')}
                  </th>
                  <th className="py-2 text-start font-medium">
                     {t('variantSkuLabel')}
                  </th>
                  <th className="py-2 text-start font-medium">
                     {t('variantPriceLabel')}
                  </th>
                  <th className="py-2 text-start font-medium">
                     {t('variantDiscountLabel')}
                  </th>
                  <th className="py-2 text-start font-medium">
                     {t('stockLabel')}
                  </th>
                  <th className="py-2 text-start font-medium">
                     {t('variantImageLabel')}
                  </th>
                  <th className="py-2 text-start font-medium">
                     {t('variantAvailableLabel')}
                  </th>
               </tr>
            </thead>
            <tbody>
               {rows.map((row, rowIndex) => (
                  <tr
                     key={rowIndex}
                     className="border-b border-border last:border-b-0"
                  >
                     <td className="py-2 font-medium">
                        {/* Row numbers, so a support call can say «row 7»
                           instead of «the black one, but the second». */}
                        <span className="me-1.5 text-xs text-muted-foreground tabular-nums">
                           {new Intl.NumberFormat('fa-IR').format(
                              rowIndex + 1
                           )}
                        </span>
                        {row.values.join(' / ') || '—'}
                     </td>
                     <td className="py-2">
                        <Input
                           aria-label={t('variantSkuLabel')}
                           disabled={disabled}
                           className="h-8 w-28 text-xs"
                           value={row.sku ?? ''}
                           onChange={(event) => {
                              onPatch(rowIndex, { sku: event.target.value })
                           }}
                        />
                     </td>
                     <td className="py-2">
                        <Input
                           inputMode="decimal"
                           dir="ltr"
                           aria-label={t('variantPriceLabel')}
                           disabled={disabled}
                           className="h-8 w-32 text-xs"
                           value={row.price ?? ''}
                           onChange={(event) => {
                              onPatch(rowIndex, {
                                 price: numberOrUndefined(event.target.value),
                              })
                           }}
                        />
                     </td>
                     <td className="py-2">
                        <Input
                           inputMode="decimal"
                           dir="ltr"
                           aria-label={t('variantDiscountLabel')}
                           disabled={disabled}
                           className="h-8 w-28 text-xs"
                           value={row.discount ?? ''}
                           onChange={(event) => {
                              onPatch(rowIndex, {
                                 discount: numberOrUndefined(
                                    event.target.value
                                 ),
                              })
                           }}
                        />
                     </td>
                     <td className="py-2">
                        <Input
                           inputMode="decimal"
                           dir="ltr"
                           aria-label={t('stockLabel')}
                           disabled={disabled}
                           className="h-8 w-24 text-xs"
                           value={row.stock ?? ''}
                           onChange={(event) => {
                              onPatch(rowIndex, {
                                 stock: numberOrUndefined(event.target.value),
                              })
                           }}
                        />
                     </td>
                     <td className="py-2">
                        {/* Optional: an empty value means this combination
                           shows the product's own gallery. */}
                        <Input
                           type="url"
                           aria-label={t('variantImageLabel')}
                           disabled={disabled}
                           placeholder="https://"
                           className="h-8 w-40 text-xs"
                           value={row.image ?? ''}
                           onChange={(event) => {
                              onPatch(rowIndex, {
                                 image: event.target.value || null,
                              })
                           }}
                        />
                     </td>
                     <td className="py-2">
                        <Checkbox
                           aria-label={t('variantAvailableLabel')}
                           disabled={disabled}
                           /* `!== false` keeps the optional field branch-free:
                              undefined means available. */
                           checked={row.isAvailable !== false}
                           onCheckedChange={(checked) => {
                              onPatch(rowIndex, {
                                 isAvailable: checked === true,
                              })
                           }}
                        />
                     </td>
                  </tr>
               ))}
            </tbody>
         </table>
      </div>
   )
}

/** Re-exported so the step does not import the constant from two places. */


export {MAX_VARIANTS_PER_PRODUCT} from '@/lib/variants'