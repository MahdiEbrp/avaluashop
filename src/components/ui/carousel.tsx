'use client'

import { cn } from '@/lib/utils'
import useEmblaCarousel from 'embla-carousel-react'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

/**
 * Generic horizontal carousel (Embla). Slides laid out in RTL; arrow buttons
 * appear on ≥md screens and respect the current scroll bounds. Children are
 * the slides — each wrapper gets `itemClassName` for its width.
 */
export function Carousel({
   children,
   itemClassName,
   ariaLabel,
   previousLabel,
   nextLabel,
   options,
   className,
   viewportClassName,
}: Readonly<{
   children: React.ReactNode
   /** Width of each slide, e.g. `basis-2/3 sm:basis-1/3 lg:basis-1/6`. */
   itemClassName?: string
   ariaLabel?: string
   previousLabel?: string
   nextLabel?: string
   options?: NonNullable<Parameters<typeof useEmblaCarousel>[0]>
   className?: string
   viewportClassName?: string
}>) {
   const [emblaRef, emblaApi] = useEmblaCarousel({
      direction: 'rtl',
      align: 'start',
      containScroll: 'trimSnaps',
      ...options,
   })
   const [canScrollPrev, setCanScrollPrev] = useState(false)
   const [canScrollNext, setCanScrollNext] = useState(false)

   const updateButtons = useCallback(() => {
      /* v8 ignore next -- only invoked while emblaApi is set (the effect guards) */
      if (!emblaApi) return
      /* In RTL Embla still reports prev/next in document order. */
      setCanScrollPrev(emblaApi.canScrollPrev())
      setCanScrollNext(emblaApi.canScrollNext())
   }, [emblaApi])

   useEffect(() => {
      if (!emblaApi) return
      /* Initial sync is deferred a macrotask so mount never setStates synchronously */
      const immediate = globalThis.setTimeout(updateButtons, 0)
      emblaApi.on('select', updateButtons)
      emblaApi.on('reInit', updateButtons)
      return () => {
         globalThis.clearTimeout(immediate)
         emblaApi.off('select', updateButtons)
         emblaApi.off('reInit', updateButtons)
      }
   }, [emblaApi, updateButtons])

   const items = Array.isArray(children) ? children : [children]

   return (
      <div
         className={cn('relative', className)}
         role="group"
         aria-roledescription="carousel"
         aria-label={ariaLabel}
      >
         <div
            className={cn('overflow-hidden', viewportClassName)}
            ref={emblaRef}
         >
            <div className="flex touch-pan-y gap-3">
               {items.map((child, index) => (
                  <div
                     key={index}
                     role="group"
                     aria-roledescription="slide"
                     aria-label={`${index + 1} / ${items.length}`}
                     className={cn('min-w-0 shrink-0 grow-0', itemClassName)}
                  >
                     {child}
                  </div>
               ))}
            </div>
         </div>
         <button
            type="button"
            aria-label={previousLabel ?? 'قبلی'}
            disabled={!canScrollPrev}
            onClick={() => emblaApi?.scrollPrev()}
            className="absolute -end-4 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md transition hover:border-digikala hover:text-digikala disabled:pointer-events-none disabled:opacity-0 md:inline-flex"
         >
            <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
         </button>
         <button
            type="button"
            aria-label={nextLabel ?? 'بعدی'}
            disabled={!canScrollNext}
            onClick={() => emblaApi?.scrollNext()}
            className="absolute -start-4 top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md transition hover:border-digikala hover:text-digikala disabled:pointer-events-none disabled:opacity-0 md:inline-flex"
         >
            <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
         </button>
      </div>
   )
}
