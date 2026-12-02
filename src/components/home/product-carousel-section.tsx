import { cn } from '@/lib/utils'
import type { ProductSummary } from '@/types/product'
import { ProductCard } from '@/components/product/product-card'
import { Carousel } from '@/components/ui/carousel'
import { SectionHeader } from '@/components/ui/section-header'

/**
 * Titled product rail (special offers, new arrivals…). Cards are the shared
 * `ProductCard`; the section disappears entirely when there is nothing to show.
 */
export function ProductCarouselSection({
   title,
   subtitle,
   products,
   actionLabel,
   actionHref,
   ariaLabel,
   className,
}: Readonly<{
   title: string
   subtitle?: string
   products: ProductSummary[]
   actionLabel?: string
   actionHref?: string
   ariaLabel?: string
   className?: string
}>) {
   if (products.length === 0) return null

   return (
      <section aria-label={ariaLabel ?? title} className={className}>
         <SectionHeader
            title={title}
            subtitle={subtitle}
            actionLabel={actionLabel}
            actionHref={actionHref}
         />
         <Carousel
            ariaLabel={title}
            itemClassName="basis-1/2 sm:basis-1/3 md:basis-1/4 xl:basis-1/5"
            previousLabel="قبلی"
            nextLabel="بعدی"
         >
            {products.map((product) => (
               <ProductCard key={product.id} product={product} />
            ))}
         </Carousel>
      </section>
   )
}
