'use client'

import { cn } from '@/lib/utils'
import { ArrowUpIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

/**
 * Floating «بازگشت به بالا» after 400px of scroll. Bottom offset clears the
 * mobile bottom navigation (56px + safe area).
 */
export function BackToTopButton({ className }: Readonly<{ className?: string }>) {
   const t = useTranslations('backToTop')
   const [visible, setVisible] = useState(false)

   useEffect(() => {
      function onScroll() {
         setVisible(globalThis.scrollY > 400)
      }
      onScroll()
      globalThis.addEventListener('scroll', onScroll, { passive: true })
      return () => {
         globalThis.removeEventListener('scroll', onScroll)
      }
   }, [])

   if (!visible) return null

   return (
      <button
         type="button"
         aria-label={t('label')}
         onClick={() => {
            globalThis.scrollTo({ top: 0, behavior: 'smooth' })
         }}
         className={cn(
            'fixed bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] end-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-lg transition hover:border-digikala hover:text-digikala lg:bottom-6',
            className
         )}
      >
         <ArrowUpIcon className="h-6 w-6" aria-hidden="true" />
      </button>
   )
}
