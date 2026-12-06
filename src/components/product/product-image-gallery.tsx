'use client'

import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'
import useEmblaCarousel from 'embla-carousel-react'
import { ChevronLeftIcon, ChevronRightIcon, ZoomInIcon } from 'lucide-react'
import Image from 'next/image'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'

import { useVariantImage } from './variant-image-context'

const faDigits = new Intl.NumberFormat('fa-IR', { useGrouping: false })

/**
 * PDP gallery: Embla main track (swipe on mobile) + thumbnail rail; hover
 * zoom on fine pointers; click/Enter opens a fullscreen lightbox with arrow
 * navigation and Escape. Images come from the product record — no placeholders.
 */
export function ProductImageGallery({
   images,
   alt,
   counterLabel,
   zoomLabel,
   previousLabel,
   nextLabel,
   emptyLabel,
   className,
}: Readonly<{
   images: string[]
   alt: string
   /** Accessible name for the "N of M" counter (role=status live region). */
   counterLabel?: string
   zoomLabel?: string
   previousLabel?: string
   nextLabel?: string
   emptyLabel: string
   className?: string
}>) {
   /* The variant the shopper picked, if any. Its photo is shown first, which
      is what makes «مشکی» show the black unit — the alternative was leaving
      the gallery on the product's own cover while the buy box sold something
      else. Prepending keeps the carousel, the thumbnail rail and the lightbox
      working on a single array, so nothing downstream needs to know. */
   const { image: variantImage } = useVariantImage()
   const shownImages = useMemo(() => {
      if (!variantImage) return images
      /* A variant image that is already in the gallery must not appear twice. */
      return images.includes(variantImage) ? images : [variantImage, ...images]
   }, [variantImage, images])

   const [emblaRef, emblaApi] = useEmblaCarousel({
      direction: 'rtl',
      loop: shownImages.length > 1,
   })
   const [selected, setSelected] = useState(0)
   const [lightboxOpen, setLightboxOpen] = useState(false)
   const [zooming, setZooming] = useState(false)
   const [origin, setOrigin] = useState('50% 50%')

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

   if (shownImages.length === 0) {
      return (
         <div
            className={cn(
               'flex h-80 items-center justify-center rounded-2xl border border-dashed border-border bg-secondary text-sm text-muted-foreground',
               className
            )}
         >
            {emptyLabel}
         </div>
      )
   }

   const current = shownImages[Math.min(selected, shownImages.length - 1)]

   return (
      <div className={cn('flex flex-col gap-3', className)}>
         <div className="relative overflow-hidden rounded-2xl border border-border bg-secondary">
            <div
               ref={emblaRef}
               className="overflow-hidden"
               role="region"
               aria-label={alt}
            >
               <div className="flex touch-pan-y">
                  {shownImages.map((src, index) => (
                     <button
                        key={`${src}-${index}`}
                        type="button"
                        tabIndex={-1}
                        aria-hidden="true"
                        onClick={() => {
                           setLightboxOpen(true)
                        }}
                        onMouseMove={(event) => {
                           const rect =
                              event.currentTarget.getBoundingClientRect()
                           const x =
                              ((event.clientX - rect.left) / rect.width) * 100
                           const y =
                              ((event.clientY - rect.top) / rect.height) * 100
                           setOrigin(`${x}% ${y}%`)
                        }}
                        onMouseEnter={() => {
                           setZooming(true)
                        }}
                        onMouseLeave={() => {
                           setZooming(false)
                        }}
                        className="relative aspect-square min-h-72 shrink-0 grow-0 basis-full cursor-zoom-in outline-none"
                     >
                        <Image
                           src={src}
                           alt={`${alt} — ${faDigits.format(index + 1)}`}
                           fill
                           priority={index === 0}
                           sizes="(min-width: 1024px) 35vw, 100vw"
                           className={cn(
                              'object-contain p-4 transition-transform duration-150',
                              zooming &&
                                 index === selected &&
                                 'scale-175 origin-(--zoom-origin)'
                           )}
                           style={
                              zooming && index === selected
                                 ? ({
                                      '--zoom-origin': origin,
                                   } as CSSProperties)
                                 : undefined
                           }
                        />
                     </button>
                  ))}
               </div>
            </div>
            <span
               role="status"
               aria-label={counterLabel}
               className="pointer-events-none absolute bottom-3 end-3 rounded-full bg-black/55 px-2 py-0.5 text-2xs tabular-nums text-white"
            >
               {faDigits.format(selected + 1)} از{' '}
               {faDigits.format(shownImages.length)}
            </span>
            <button
               type="button"
               aria-label={zoomLabel ?? 'نمایش در اندازه کامل'}
               onClick={() => {
                  setLightboxOpen(true)
               }}
               className="absolute bottom-3 start-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white transition hover:bg-black/70"
            >
               <ZoomInIcon className="h-5 w-5" aria-hidden="true" />
            </button>
         </div>

         {shownImages.length > 1 ? (
            <div
               className="flex gap-2 overflow-x-auto pb-1"
               role="tablist"
               aria-label={alt}
            >
               {shownImages.map((src, index) => {
                  const active = index === selected
                  return (
                     <button
                        key={`${src}-thumb-${index}`}
                        role="tab"
                        aria-selected={active}
                        aria-label={faDigits.format(index + 1)}
                        onClick={() => {
                           scrollTo(index)
                        }}
                        className={cn(
                           'relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border bg-secondary transition md:h-20 md:w-20',
                           active
                              ? 'border-digikala ring-1 ring-digikala'
                              : 'border-border hover:border-digikala/50'
                        )}
                     >
                        <Image
                           src={src}
                           alt=""
                           fill
                           sizes="80px"
                           className="object-contain p-1"
                        />
                     </button>
                  )
               })}
            </div>
         ) : null}

         <Modal
            isOpen={lightboxOpen}
            onClose={() => {
               setLightboxOpen(false)
            }}
            size="fullscreen"
            hideChrome
            title={alt}
         >
            <div className="relative flex h-full w-full items-center justify-center p-6">
               <Image
                  src={current}
                  alt={alt}
                  fill
                  sizes="100vw"
                  className="object-contain p-6"
               />
               {shownImages.length > 1 ? (
                  <>
                     <button
                        type="button"
                        aria-label={nextLabel ?? 'تصویر بعدی'}
                        onClick={() => {
                           emblaApi?.scrollNext()
                        }}
                        className="absolute start-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20"
                     >
                        <ChevronRightIcon
                           className="h-6 w-6"
                           aria-hidden="true"
                        />
                     </button>
                     <button
                        type="button"
                        aria-label={previousLabel ?? 'تصویر قبلی'}
                        onClick={() => {
                           emblaApi?.scrollPrev()
                        }}
                        className="absolute end-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20"
                     >
                        <ChevronLeftIcon
                           className="h-6 w-6"
                           aria-hidden="true"
                        />
                     </button>
                  </>
               ) : null}
            </div>
         </Modal>
      </div>
   )
}
