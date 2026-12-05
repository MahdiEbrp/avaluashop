import { cn } from '@/lib/utils'
import type { RatingSummary } from '@/types/product'
import Link from 'next/link'
import { RatingStars } from './rating-stars'

/**
 * PDP title block: brand eyebrow, the product h1, the rating row linking to
 * the reviews section, and the short description lead. Server component.
 */
export function ProductTitleBlock({
   brand,
   title,
   rating,
   reviewsHref = '#reviews',
   reviewsLabel,
   className,
}: Readonly<{
   brand?: { id: string; title: string } | null
   title: string
   rating?: RatingSummary | null
   reviewsHref?: string
   reviewsLabel?: string
   className?: string
}>) {
   return (
      <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
         {brand?.title ? (
            <Link
               href={`/products?brand=${encodeURIComponent(brand.title)}`}
               className="w-fit text-xs font-semibold text-digikala transition-opacity hover:opacity-80"
            >
               {brand.title}
            </Link>
         ) : null}
         <h1 className="text-lg font-bold leading-7 text-foreground md:text-2xl md:leading-9">
            {title}
         </h1>
         {rating && rating.count > 0 ? (
            <a
               href={reviewsHref}
               className="inline-flex w-fit items-center gap-2 transition-opacity hover:opacity-80"
            >
               <RatingStars average={rating.average} size="sm" />
               <span className="text-xs text-muted-foreground underline-offset-2 hover:underline">
                  {reviewsLabel ?? `${rating.count} دیدگاه`}
               </span>
            </a>
         ) : null}
      </div>
   )
}
