import { cn } from '@/lib/utils'
import type { PromoBanner } from '@/types/home'
import Image from 'next/image'
import Link from 'next/link'

/**
 * The promo tiles row — 1 column on phones, 2 on ≥sm, 4 on ≥lg. Fed by the
 * admin-managed `Banner` table; renders nothing without banners.
 */
export function PromoBannerGrid({
   banners,
   ariaLabel,
   className,
}: Readonly<{
   banners: PromoBanner[]
   ariaLabel: string
   className?: string
}>) {
   if (banners.length === 0) return null

   return (
      <section
         aria-label={ariaLabel}
         className={cn(
            'grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4',
            className
         )}
      >
         {banners.map((banner) => (
            <Link
               key={banner.id}
               href={banner.href}
               className="group relative aspect-[16/10] overflow-hidden rounded-2xl bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
               <Image
                  src={banner.image}
                  alt={banner.label}
                  fill
                  sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
               />
               <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent"
               />
               <span className="absolute inset-x-3 bottom-2 text-xs font-bold text-white drop-shadow md:text-sm">
                  {banner.label}
               </span>
            </Link>
         ))}
      </section>
   )
}
