'use client'

import { cn } from '@/lib/utils'
import { useEffect, useRef, useState } from 'react'

/**
 * PDP section tabs with IntersectionObserver scroll-spy. Only the sections
 * present on the page are passed as tabs; clicking smooth-scrolls and moves
 * focus target. Uses scroll-margin (`scroll-mt-*`) on the sections to offset
 * the sticky header.
 */
export function ProductSectionTabs({
   tabs,
   className,
}: Readonly<{
   tabs: { id: string; label: string }[]
   className?: string
}>) {
   const [active, setActive] = useState(tabs[0]?.id ?? '')
   const navRef = useRef<HTMLElement>(null)

   useEffect(() => {
      if (tabs.length === 0) return
      if (typeof IntersectionObserver === 'undefined') return

      const sections = tabs
         .map((tab) => document.querySelector<HTMLElement>(`#${CSS.escape(tab.id)}`))
         .filter((node): node is HTMLElement => node !== null)
      if (sections.length === 0) return

      const observer = new IntersectionObserver(
         (entries) => {
            /* Pick the section closest to the top of the viewport that is
               still meaningfully visible. */
            const visible = entries
               .filter((entry) => entry.isIntersecting)
               .toSorted(
                  (a, b) =>
                     Math.abs(a.boundingClientRect.top) -
                     Math.abs(b.boundingClientRect.top)
               )[0]
            if (visible?.target.id) setActive(visible.target.id)
         },
         { rootMargin: '-20% 0px -65% 0px', threshold: 0 }
      )

      for (const section of sections) observer.observe(section)

      return () => {
         observer.disconnect()
      }
   }, [tabs])

   if (tabs.length === 0) return null

   return (
      <nav
         ref={navRef}
         aria-label="بخش‌های محصول"
         className={cn(
            'sticky top-14 z-30 -mx-4 overflow-x-auto border-b border-border bg-background/95 px-4 backdrop-blur lg:top-16',
            className
         )}
      >
         <div role="tablist" className="flex gap-1 whitespace-nowrap">
            {tabs.map((tab) => {
               const isActive = tab.id === active
               return (
                  <button
                     key={tab.id}
                     role="tab"
                     aria-selected={isActive}
                     aria-controls={tab.id}
                     id={`tab-${tab.id}`}
                     onClick={() => {
                        setActive(tab.id)
                        document
                           .querySelector(`#${CSS.escape(tab.id)}`)
                           ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                     }}
                     className={cn(
                        'border-b-2 border-transparent px-4 py-3 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground md:text-sm',
                        isActive && 'border-digikala text-digikala'
                     )}
                  >
                     {tab.label}
                  </button>
               )
            })}
         </div>
      </nav>
   )
}
