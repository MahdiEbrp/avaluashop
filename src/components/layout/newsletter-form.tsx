'use client'

import { Button } from '@/components/ui/button'
import { useAuthenticated } from '@/hooks/useAuthentication'
import { MailCheckIcon, SendIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

/**
 * «عضویت در خبرنامه». The subscription endpoint works on the signed-in
 * account's email, so members subscribe in place and guests are sent to
 * /login — collecting a stray address would only pretend to work.
 */
export function NewsletterForm({ className }: Readonly<{ className?: string }>) {
   const t = useTranslations('footer')
   const { authenticated } = useAuthenticated()
   const router = useRouter()
   const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>(
      'idle'
   )

   async function subscribe() {
      if (!authenticated) {
         router.push('/login')
         return
      }
      setState('loading')
      try {
         const response = await fetch('/api/subscription/email', {
            method: 'POST',
            cache: 'no-store',
         })
         setState(response.ok ? 'done' : 'error')
      } catch {
         setState('error')
      }
   }

   return (
      <div className={className}>
         <span className="text-xs font-bold text-foreground">
            {t('newsletterTitle')}
         </span>
         <p className="mt-1 text-[10px] leading-4 text-muted-foreground">
            {t('newsletterHint')}
         </p>
         {state === 'done' ? (
            <p
               role="status"
               className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-success"
            >
               <MailCheckIcon className="h-4 w-4" aria-hidden="true" />
               {t('newsletterDone')}
            </p>
         ) : (
            <Button
               type="button"
               onClick={() => void subscribe()}
               disabled={state === 'loading'}
               className="mt-2 h-10 gap-1.5 rounded-xl px-4 text-xs"
            >
               <SendIcon className="h-4 w-4" aria-hidden="true" />
               {authenticated ? t('newsletterCta') : t('newsletterLoginCta')}
            </Button>
         )}
         {state === 'error' ? (
            <p role="alert" className="mt-1 text-[10px] font-semibold text-crimson">
               {t('newsletterError')}
            </p>
         ) : null}
      </div>
   )
}
