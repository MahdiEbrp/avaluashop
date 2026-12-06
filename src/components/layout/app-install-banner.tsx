'use client'

import { cn } from '@/lib/utils'
import { SmartphoneIcon, XIcon } from 'lucide-react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useState, useSyncExternalStore } from 'react'

const STORAGE_KEY = 'avalunashop:app-install-dismissed'

/* sessionStorage is the cross-mount source of truth; useSyncExternalStore
   reads it after hydration (server snapshot stays `false` so SSR markup
   matches the first client render). */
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
 * Mobile-only «install the app» bar with a link to the real /install wizard.
 * Dismissal persists for the session only. Hidden at ≥md entirely.
 */
export function AppInstallBanner({ className }: Readonly<{ className?: string }>) {
   const t = useTranslations('appInstall')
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
            'relative flex h-14 items-center gap-2 border-b border-border bg-digikala-soft px-3 md:hidden',
            className
         )}
      >
         <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-digikala text-white"
         >
            <SmartphoneIcon className="h-5 w-5" />
         </span>
         <span className="flex min-w-0 flex-col leading-4">
            <span className="text-2xs font-bold text-foreground">
               {t('title')}
            </span>
            <span className="text-4xs text-muted-foreground">
               {t('subtitle')}
            </span>
         </span>
         <Link
            href="/install"
            className="ms-auto me-8 inline-flex h-8 shrink-0 items-center rounded-lg bg-digikala px-3 text-2xs font-bold text-white transition hover:bg-crimson"
         >
            {t('action')}
         </Link>
         <button
            type="button"
            aria-label={t('dismiss')}
            onClick={() => {
               setDismissedLocally(true)
               dismiss()
            }}
            className="absolute end-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
         >
            <XIcon className="h-4 w-4" aria-hidden="true" />
         </button>
      </div>
   )
}
