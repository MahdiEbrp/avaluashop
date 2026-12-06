'use client'

import { cn } from '@/lib/utils'
import { XIcon, BadgePercentIcon } from 'lucide-react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useState, useSyncExternalStore } from 'react'

const STORAGE_KEY = 'avalunashop:promo-top-dismissed'

/* sessionStorage is the cross-mount source of truth; useSyncExternalStore
   reads it after hydration (server snapshot stays `false` so SSR markup matches the
   first client render). */
function unsubscribeNoop() {
   /* sessionStorage never changes behind our back in-tab; nothing to unsubscribe. */
}

const subscribeNoop = () => unsubscribeNoop

function getSnapshot(): boolean {
   try {
      return globalThis.sessionStorage?.getItem(STORAGE_KEY) === '1'
   } catch {
      /* Storage blocked — keep showing the bar. */
      return false
   }
}

function getServerSnapshot(): boolean {
   return false
}

/** Persisted dismissal; local state covers browsers where storage is blocked. */
function dismiss() {
   try {
      globalThis.sessionStorage?.setItem(STORAGE_KEY, '1')
   } catch {
      /* Storage blocked — the bar just reappears next mount. */
   }
}

/**
 * The crimson announcement bar. Dismissed state lives in sessionStorage —
 * a closed promo stays closed for the visit, not forever.
 */
export function PromoTopBanner({ className }: Readonly<{ className?: string }>) {
   const t = useTranslations('promoTop')
   const [dismissedLocally, setDismissedLocally] = useState(false)
   const dismissedThisSession = useSyncExternalStore(
      subscribeNoop,
      getSnapshot,
      getServerSnapshot
   )
   const dismissed = dismissedLocally || dismissedThisSession

   if (dismissed) return null

   return (
      <div
         role="region"
         aria-label={t('aria')}
         className={cn(
            'relative flex h-9 items-center justify-center gap-2 bg-brand-gradient px-10 text-center text-2xs font-bold text-white md:h-10 md:text-xs',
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
               setDismissedLocally(true)
               dismiss()
            }}
            className="absolute end-2 inline-flex h-7 w-7 items-center justify-center rounded-full text-white/90 transition hover:bg-white/20 hover:text-white"
         >
            <XIcon className="h-4 w-4" aria-hidden="true" />
         </button>
      </div>
   )
}
