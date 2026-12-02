import { cn } from '@/lib/utils'
import type { BrandItem } from '@/types/home'
import Image from 'next/image'
import Link from 'next/link'
import { SectionHeader } from '@/components/ui/section-header'

/**
 * «برندهای محبوب» — brand logos when the admin uploaded them, a monogram
 * tile otherwise. Real catalog data only.
 */
export function BrandStrip({
   brands,
   title,
   ariaLabel,
   className,
}: Readonly<{
   brands: BrandItem[]
   title: string
   ariaLabel: string
   className?: string
}>) {
   if (brands.length === 0) return null

   return (
      <section aria-label={ariaLabel} className={className}>
         <SectionHeader title={title} />
         <div className="flex gap-3 overflow-x-auto pb-2 md:flex-wrap md:overflow-visible">
            {brands.map((brand) => (
               <Link
                  key={brand.id}
                  href={brand.href}
                  className="group flex h-24 w-28 shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card p-2 text-center transition hover:border-digikala/40 hover:shadow-sm md:h-28 md:w-36"
               >
                  {brand.logo ? (
                     <span className="relative block h-12 w-20 md:h-14 md:w-24">
                        <Image
                           src={brand.logo}
                           alt={brand.title}
                           fill
                           sizes="96px"
                           className="object-contain"
                        />
                     </span>
                  ) : (
                     <span
                        aria-hidden="true"
                        className="flex h-12 w-12 items-center justify-center rounded-xl bg-secondary text-lg font-black text-muted-foreground transition group-hover:text-digikala"
                     >
                        {brand.title.trim().slice(0, 1)}
                     </span>
                  )}
                  <span className="max-w-24 truncate text-[10px] font-medium text-muted-foreground">
                     {brand.title}
                  </span>
               </Link>
            ))}
         </div>
      </section>
   )
}
