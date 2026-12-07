import { LoginBrandPanel } from '@/components/admin/login-brand-panel'
import config from '@/config/site'
import messages from '@/message/fa.json'
import { Metadata } from 'next'
import { createTranslator, useTranslations } from 'next-intl'
import Link from 'next/link'

import { UserAuthForm } from './components/user-auth-form'

const adminAuthMetaT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminAuth',
})

export const metadata: Metadata = {
   title: adminAuthMetaT('metaTitle'),
   description: adminAuthMetaT('metaDescription'),
}

/**
 * Split sign-in screen.
 *
 * The old panel was a `bg-brand-ink` rectangle with the logo in `currentColor`,
 * which is inherited near-black — so the store name was invisible on the dark
 * ground. It also had nothing else on it, and the form sat on the page
 * background with no card.
 *
 * `h-dvh`, not `h-screen`: on mobile browsers `100vh` includes the URL bar and
 * the form's bottom edge falls off the screen.
 */
export default function AuthenticationPage() {
   const t = useTranslations('adminAuth')
   const authT = useTranslations('auth')

   return (
      <div className="grid min-h-dvh lg:grid-cols-2">
         <LoginBrandPanel storeName={config.name} />

         <div className="bg-background flex items-center justify-center px-4 py-10 sm:px-8">
            <div className="bg-card shadow-card w-full max-w-sm rounded-lg border border-border p-6 sm:p-8">
               <div className="mb-6 flex flex-col gap-1.5">
                  <h1 className="text-2xl font-semibold">{t('heading')}</h1>
                  <p className="text-muted-foreground text-xs">
                     {t('subheadingPassword')}
                  </p>
               </div>
               <UserAuthForm />
               <p className="text-muted-foreground mt-6 text-center text-xs">
                  {authT('privacyPrefix')}{' '}
                  <Link href="/privacy" className="text-foreground underline underline-offset-4">
                     {authT('privacyLink')}
                  </Link>
               </p>
            </div>
         </div>
      </div>
   )
}
