'use client'

import type { LocalCartProduct, LocalCartVariant } from '@/lib/cart'
import { cn } from '@/lib/utils'
import {
   type SelectableVariant,
   isVariantValueAvailable,
   resolveEffectiveSale,
   resolveVariantSale,
   selectVariantForSelection,
} from '@/lib/variants'
import type {
   VariantOption,
   VariantSelection,
   VariantValue,
} from '@/types/product'
import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useState } from 'react'

import { BuyBox } from './buy-box'
import { StickyMobileBuyBar } from './sticky-mobile-buy-bar'
import { useVariantImage } from './variant-image-context'
import { VariantSelector } from './variant-selector'

/**
 * One variant row as the PDP selection logic sees it. `values` maps an option
 * (axis) id to the option-value id this variant offers on that axis; `title`
 * is the pre-derived «مشکی / ۲۵۶GB» label snapshotted into cart lines.
 */
export interface PdpVariant extends SelectableVariant {
   price: number | null
   discount: number | null
   image: string | null
   title: string | null
}

/**
 * Option axes without the computed `available` flag — the server ships the
 * raw axes and this component derives availability from `variants` (initially
 * and again after every click, so values that lose their last sellable
 * combination get struck through).
 */
export type VariantOptionInput = Omit<VariantOption, 'values'> & {
   values: Omit<VariantValue, 'available'>[]
}

/**
 * The PDP purchase unit for variant products: option pickers, the buy box and
 * the sticky mobile bar sharing ONE selection state, rendered from the same
 * fragment so the grid columns and the fixed bar stay in sync.
 *
 * Until a full combination is picked the price block shows the product-level
 * aggregate (cheapest variant / total stock — the same «از …» semantics as
 * the listing cards); once picked it shows that variant's own sale, stock and
 * availability, and add-to-cart carries the variant snapshot.
 */
export function VariantPurchase({
   product,
   options,
   variants,
   sellerName,
   className,
}: Readonly<{
   product: LocalCartProduct & {
      isAvailable: boolean
      isFastDelivery?: boolean
      stock: number
   }
   options: VariantOptionInput[]
   variants: PdpVariant[]
   sellerName: string
   className?: string
}>) {
   const t = useTranslations('pdp')
   const [selection, setSelection] = useState<VariantSelection>({})

   const selected = selectVariantForSelection(variants, selection)

   /* Tell the gallery which photo belongs to the picked combination. A
      variant without its own image leaves the product gallery alone. */
   const { setImage } = useVariantImage()
   useEffect(() => {
      setImage(selected?.image ?? null)
   }, [selected?.image, setImage])

   /* Cross-filtered availability for the picker. */
   const selectorOptions = useMemo(
      () =>
         options.map((option) => ({
            ...option,
            values: option.values.map((value) => ({
               ...value,
               available: isVariantValueAvailable(
                  variants,
                  selection,
                  option.id,
                  value.id
               ),
            })),
         })),
      [options, variants, selection]
   )

   const base = {
      price: product.price,
      discount: product.discount,
      stock: product.stock,
      isAvailable: product.isAvailable,
   }
   const effective = selected
      ? resolveVariantSale(base, selected)
      : resolveEffectiveSale(
           base,
           variants.map((variant) => ({
              price: variant.price,
              discount: variant.discount,
              stock: variant.stock,
              isAvailable: variant.isAvailable,
           }))
        )

   const snapshot: LocalCartVariant | null = selected
      ? {
           id: selected.id,
           title: selected.title,
           price: selected.price,
           discount: selected.discount,
           image: selected.image,
        }
      : null

   const effectiveProduct = {
      ...product,
      price: effective.price,
      discount: effective.discount,
      stock: effective.stock,
      isAvailable: effective.isAvailable,
   }

   return (
      <>
         <div className={cn('flex flex-col gap-4', className)}>
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
               <VariantSelector
                  options={selectorOptions}
                  value={selection}
                  onChange={setSelection}
               />
               {selected ? null : (
                  <p className="text-2xs leading-6 text-muted-foreground">
                     {t('variantNotice')}
                  </p>
               )}
            </div>
            <BuyBox
               product={effectiveProduct}
               sellerName={sellerName}
               variant={snapshot}
            />
         </div>
         <StickyMobileBuyBar product={effectiveProduct} variant={snapshot} />
      </>
   )
}
