'use client'

import { cn } from '@/lib/utils'
import { SmartphoneIcon, XIcon } from 'lucide-react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

const STORAGE_KEY = 'avaluashop:app-install-dismissed'

/**
 * Mobile-only «install the app» bar with a link to the real /install wizard.
 * Dismissal persists for the session only. Hidden at ≥md entirely.
 */
export function AppInstallBanner({ className }: Readonly<{ className?: string }>) {
   const t = useTranslations('appInstall')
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
            <span className="text-[11px] font-bold text-foreground">
               {t('title')}
            </span>
            <span className="text-[9px] text-muted-foreground">
               {t('subtitle')}
            </span>
         </span>
         <Link
            href="/install"
            className="ms-auto me-8 inline-flex h-8 shrink-0 items-center rounded-lg bg-digikala px-3 text-[11px] font-bold text-white transition hover:bg-crimson"
         >
            {t('action')}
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
            className="absolute end-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
         >
            <XIcon className="h-4 w-4" aria-hidden="true" />
         </button>
      </div>
   )
}
