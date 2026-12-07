'use client'

import { formatter } from '@/lib/utils'
import messages from '@/message/fa.json'
import { ImageIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Image from 'next/image'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

export interface ProductPreviewCardProps {
   title: string
   price: number
   discount: number
   images: readonly string[]
   brand?: string
   /** Drafts are shown with a slash-price and a «پیش‌نویس» chip. */
   published: boolean
}

/**
 * The product as the storefront will render it.
 *
 * A preview, not a live component: the storefront card is a server component
 * with its own data shape, and importing it here would drag a Prisma type into
 * the wizard bundle. What matters is that the *numbers* are the real ones —
 * `price - discount`, formatted with the same `formatter` the storefront uses —
 * because the most common publishing mistake is a discount entered as the final
 * price, and the only way to catch it is to see it.
 */
export function ProductPreviewCard({
   title,
   price,
   discount,
   images,
   brand,
   published,
}: Readonly<ProductPreviewCardProps>) {
   const finalPrice = Math.max(price - discount, 0)
   const hasDiscount = discount > 0 && price > 0
   const cover = images[0]

   return (
      <section aria-labelledby="preview-heading" className="flex flex-col gap-2">
         <div className="flex items-baseline justify-between gap-2">
            <h2
               id="preview-heading"
               className="text-muted-foreground text-xs font-medium"
            >
               {t('previewTitle')}
            </h2>
            <span className="text-muted-foreground text-2xs">
               {published ? t('previewPublished') : t('statusDraft')}
            </span>
         </div>

         <article className="bg-card overflow-hidden rounded-lg border border-border">
            <div className="bg-secondary relative aspect-square w-full">
               {cover ? (
                  <Image
                     src={cover}
                     alt=""
                     fill
                     sizes="288px"
                     className="object-cover"
                  />
               ) : (
                  <div className="text-muted-foreground/60 flex h-full flex-col items-center justify-center gap-1.5">
                     <ImageIcon className="size-6" aria-hidden />
                     <span className="text-2xs">{t('previewNoImage')}</span>
                  </div>
               )}
            </div>

            <div className="flex flex-col gap-1.5 p-3">
               {brand ? (
                  <p className="text-muted-foreground text-2xs">{brand}</p>
               ) : null}

               {/* The real title, clamped the way a card clamps it. */}
               <p className="line-clamp-2 min-h-9 text-xs font-medium">
                  {title.trim() || t('previewUntitled')}
               </p>

               {/* `formatter.format` already appends «تومان» — the unit is
                   not repeated here. */}
               <p className="text-sm font-semibold tabular-nums">
                  {formatter.format(finalPrice)}
               </p>

               {hasDiscount ? (
                  <p className="text-muted-foreground text-2xs tabular-nums">
                     <s>{formatter.format(price)}</s>
                  </p>
               ) : null}
            </div>
         </article>
      </section>
   )
}
