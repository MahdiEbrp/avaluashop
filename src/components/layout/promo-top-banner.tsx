'use client'

import { cn } from '@/lib/utils'
import { XIcon, BadgePercentIcon } from 'lucide-react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

const STORAGE_KEY = 'avaluashop:promo-top-dismissed'

/**
 * The crimson announcement bar. Dismissed state lives in sessionStorage —
 * a closed promo stays closed for the visit, not forever.
 */
export function PromoTopBanner({ className }: Readonly<{ className?: string }>) {
   const t = useTranslations('promoTop')
   /* null = not decided yet (SSR/first paint) — render the bar to match SSR,
      then let the effect collapse it if it was dismissed this session. */
   const [dismissed, setDismissed] = useState(false)

   useEffect(() => {
      try {
         if (globalThis.sessionStorage?.getItem(STORAGE_KEY) === '1') {
            setDismissed(true)
         }
      } catch {
         /* Storage blocked — keep showing; harmless. */
      }
   }, [])

   if (dismissed) return null

   return (
      <div
         role="region"
         aria-label={t('aria')}
         className={cn(
            'relative flex h-9 items-center justify-center gap-2 bg-[linear-gradient(90deg,#d32f2f,#ef4056)] px-10 text-center text-[11px] font-bold text-white md:h-10 md:text-xs',
            className
         )}
      >
         <BadgePercentIcon className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
         <Link
            href="/products"
            className="truncate underline-offset-4 transition hover:underline"
         >
            {t('text')}
         </Link>
         <button
            type="button"
            aria-label={t('dismiss')}
            onClick={() => {
               setDismissed(true)
               try {
                  globalThis.sessionStorage?.setItem(STORAGE_KEY, '1')
               } catch {
                  /* Storage blocked — the bar just reappears next mount. */
               }
            }}
            className="absolute end-2 inline-flex h-7 w-7 items-center justify-center rounded-full text-white/90 transition hover:bg-white/20 hover:text-white"
         >
            <XIcon className="h-4 w-4" aria-hidden="true" />
         </button>
      </div>
   )
}
