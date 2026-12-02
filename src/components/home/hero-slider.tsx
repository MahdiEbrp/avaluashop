'use client'

import { cn } from '@/lib/utils'
import useEmblaCarousel from 'embla-carousel-react'
import Autoplay from 'embla-carousel-autoplay'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import type { HeroBanner } from '@/types/home'

/**
 * Hero slider fed by the admin-managed `Banner` table. Autoplays every 5s and
 * pauses on hover, focus and touch. Renders nothing when there are no banners.
 */
export function HeroSlider({
   banners,
   ariaLabel,
   previousLabel,
   nextLabel,
   className,
}: Readonly<{
   banners: HeroBanner[]
   ariaLabel: string
   previousLabel: string
   nextLabel: string
   className?: string
}>) {
   /* Created once via lazy state so the plugins array identity is stable and no ref is read during render */
   const [autoplay] = useState(() =>
      Autoplay({
         delay: 5000,
         stopOnMouseEnter: true,
         stopOnFocusIn: true,
         stopOnInteraction: false,
      })
   )
   const [emblaRef, emblaApi] = useEmblaCarousel(
      { direction: 'rtl', loop: banners.length > 1 },
      [autoplay]
   )
   const [selected, setSelected] = useState(0)

   useEffect(() => {
      function onSelect() {
         setSelected(emblaApi?.selectedScrollSnap() ?? 0)
      }
      emblaApi?.on('select', onSelect)
      onSelect()
      return () => {
         emblaApi?.off('select', onSelect)
      }
   }, [emblaApi])

   const scrollTo = useCallback(
      (index: number) => {
         emblaApi?.scrollTo(index)
      },
      [emblaApi]
   )

   if (banners.length === 0) return null

   return (
      <section
         aria-label={ariaLabel}
         className={cn('relative', className)}
      >
         <div
            className="overflow-hidden rounded-2xl md:rounded-3xl"
            ref={emblaRef}
         >
            <div className="flex touch-pan-y">
               {banners.map((banner, index) => (
                  <Link
                     key={banner.id}
                     href={banner.href}
                     aria-label={banner.label}
                     className="relative block aspect-video min-h-36 min-w-0 shrink-0 grow-0 basis-full overflow-hidden bg-secondary sm:aspect-ultrawide md:min-h-64 lg:aspect-superwide"
                  >
                     <Image
                        src={banner.image}
                        alt={banner.label}
                        fill
                        priority={index === 0}
                        sizes="(min-width: 1536px) 1400px, 100vw"
                        className="object-cover"
                     />
                     <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent"
                     />
                     <span className="absolute inset-x-4 bottom-3 text-sm font-bold text-white drop-shadow md:inset-x-8 md:bottom-6 md:text-2xl">
                        {banner.label}
                     </span>
                  </Link>
               ))}
            </div>
         </div>

         {banners.length > 1 ? (
            <>
               <button
                  type="button"
                  aria-label={nextLabel}
                  onClick={() => emblaApi?.scrollNext()}
                  className="absolute start-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white transition hover:bg-black/55 md:inline-flex"
               >
                  <ChevronRightIcon className="h-6 w-6" aria-hidden="true" />
               </button>
               <button
                  type="button"
                  aria-label={previousLabel}
                  onClick={() => emblaApi?.scrollPrev()}
                  className="absolute end-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white transition hover:bg-black/55 md:inline-flex"
               >
                  <ChevronLeftIcon className="h-6 w-6" aria-hidden="true" />
               </button>
               <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
                  {banners.map((banner, index) => (
                     <button
                        key={banner.id}
                        type="button"
                        aria-label={`${index + 1} / ${banners.length}`}
                        aria-current={selected === index}
                        onClick={() => {
                           scrollTo(index)
                        }}
                        className={cn(
                           'h-1.5 rounded-full bg-white/50 transition-all',
                           selected === index ? 'w-6 bg-white' : 'w-1.5'
                        )}
                     />
                  ))}
               </div>
            </>
         ) : null}
      </section>
   )
}
