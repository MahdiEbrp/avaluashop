'use client'

import { cn } from '@/lib/utils'
import {
   ChevronDownIcon,
   ChevronLeftIcon,
   LayoutGridIcon,
   PackageIcon,
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

export interface MegaMenuCategory {
   id: string
   title: string
   productCount: number
   /** Up to a few latest product titles for the preview pane. */
   products: { id: string; title: string }[]
}

const HOVER_INTENT_MS = 150
const faCount = new Intl.NumberFormat('fa-IR')

/**
 * Desktop category mega menu. Hover-intent (150ms) opens/keeps the panel;
 * keyboard users get a full button → list experience with Escape to close.
 */
export function CategoryMegaMenu({
   categories,
   className,
}: Readonly<{
   categories: MegaMenuCategory[]
   className?: string
}>) {
   const t = useTranslations('megaMenu')
   const [open, setOpen] = useState(false)
   const [activeId, setActiveId] = useState<string | null>(
      categories[0]?.id ?? null
   )
   const openTimer = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null)
   const closeTimer = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null)
   const rootRef = useRef<HTMLDivElement>(null)

   useEffect(
      () => () => {
         if (openTimer.current) globalThis.clearTimeout(openTimer.current)
         if (closeTimer.current) globalThis.clearTimeout(closeTimer.current)
      },
      []
   )

   /* Close on outside pointer down / Escape. */
   useEffect(() => {
      if (!open) return
      function onPointerDown(event: PointerEvent) {
         if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
            setOpen(false)
         }
      }
      function onKey(event: KeyboardEvent) {
         if (event.key === 'Escape') setOpen(false)
      }
      globalThis.addEventListener('pointerdown', onPointerDown)
      globalThis.addEventListener('keydown', onKey)
      return () => {
         globalThis.removeEventListener('pointerdown', onPointerDown)
         globalThis.removeEventListener('keydown', onKey)
      }
   }, [open])

   const scheduleOpen = () => {
      if (closeTimer.current) globalThis.clearTimeout(closeTimer.current)
      if (openTimer.current) globalThis.clearTimeout(openTimer.current)
      openTimer.current = globalThis.setTimeout(() => {
         setOpen(true)
      }, HOVER_INTENT_MS)
   }
   const scheduleClose = () => {
      if (openTimer.current) globalThis.clearTimeout(openTimer.current)
      if (closeTimer.current) globalThis.clearTimeout(closeTimer.current)
      closeTimer.current = globalThis.setTimeout(() => {
         setOpen(false)
      }, HOVER_INTENT_MS)
   }

   if (categories.length === 0) return null

   const active =
      categories.find((category) => category.id === activeId) ?? categories[0]

   return (
      <div
         ref={rootRef}
         className={cn('relative hidden lg:block', className)}
         onMouseEnter={scheduleOpen}
         onMouseLeave={scheduleClose}
      >
         <button
            type="button"
            aria-expanded={open}
            aria-haspopup="true"
            aria-controls="category-mega-panel"
            onClick={() => {
               setOpen((value) => !value)
            }}
            onFocus={scheduleOpen}
            className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-foreground transition hover:bg-secondary"
         >
            <LayoutGridIcon className="h-5 w-5 text-digikala" aria-hidden="true" />
            {t('trigger')}
            <ChevronDownIcon
               aria-hidden="true"
               className={cn(
                  'h-4 w-4 text-muted-foreground transition-transform duration-200',
                  open && 'rotate-180'
               )}
            />
         </button>

         {open ? (
            <div
               id="category-mega-panel"
               role="region"
               aria-label={t('trigger')}
               className="absolute start-0 top-[calc(100%+0.35rem)] z-40 flex h-[26rem] w-[46rem] overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl"
            >
               {/* Category list (inline-start pane) */}
               <ul
                  className="w-64 shrink-0 overflow-y-auto border-e border-border bg-secondary/40 p-2"
                  role="listbox"
                  aria-label={t('listLabel')}
               >
                  {categories.map((category) => {
                     const isActive = category.id === active.id
                     return (
                        <li key={category.id}>
                           <Link
                              href={`/products?category=${encodeURIComponent(category.title)}`}
                              role="option"
                              aria-selected={isActive}
                              onMouseEnter={() => {
                                 setActiveId(category.id)
                              }}
                              onFocus={() => {
                                 setActiveId(category.id)
                              }}
                              className={cn(
                                 'flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-medium transition',
                                 isActive
                                    ? 'bg-card font-bold text-digikala shadow-sm'
                                    : 'text-foreground hover:text-digikala'
                              )}
                           >
                              <span className="line-clamp-1">{category.title}</span>
                              <span className="flex items-center gap-1 text-[10px] font-normal tabular-nums text-muted-foreground">
                                 {faCount.format(category.productCount)}
                                 <ChevronLeftIcon className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                           </Link>
                        </li>
                     )
                  })}
               </ul>

               {/* Preview pane for the hovered category */}
               <div className="flex min-w-0 flex-1 flex-col p-4">
                  <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                     <h2 className="text-sm font-extrabold text-foreground">
                        {active.title}
                     </h2>
                     <Link
                        href={`/products?category=${encodeURIComponent(active.title)}`}
                        className="text-[11px] font-bold text-digikala hover:underline"
                     >
                        {t('viewAll')}
                     </Link>
                  </div>
                  {active.products.length > 0 ? (
                     <ul className="mt-3 grid flex-1 content-start gap-2 overflow-y-auto">
                        {active.products.map((product) => (
                           <li key={product.id}>
                              <Link
                                 href={`/products/${product.id}`}
                                 className="flex items-center gap-2 rounded-lg px-2 py-2 text-[11px] text-foreground transition hover:bg-secondary hover:text-digikala"
                              >
                                 <PackageIcon
                                    className="h-4 w-4 shrink-0 text-muted-foreground"
                                    aria-hidden="true"
                                 />
                                 <span className="line-clamp-1">{product.title}</span>
                              </Link>
                           </li>
                        ))}
                     </ul>
                  ) : (
                     <p className="mt-4 text-xs text-muted-foreground">
                        {t('empty')}
                     </p>
                  )}
               </div>
            </div>
         ) : null}
      </div>
   )
}
