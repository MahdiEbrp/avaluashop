import { APP_VERSION } from '@/lib/app-version'
import { wizardGate } from '@/lib/install-guard'
import { MAIL_SETTING_ID } from '@/lib/mail-settings'
import prisma from '@/lib/prisma'
import messages from '@/message/fa.json'
import { type Metadata } from 'next'
import { createTranslator } from 'next-intl'
import { redirect } from 'next/navigation'

import { InstallWizard } from './components/install-wizard'

const installMetaT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'install',
})

/**
 * The page's answer comes from the database and changes exactly once — when
 * installation completes. A prerendered copy would freeze whichever state the
 * build machine happened to see (a build with no database reachable baked the
 * "unavailable" screen into the output and served it forever), so the wizard is
 * rendered per request and never cached.
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
   title: installMetaT('metaTitle'),
   description: installMetaT('metaDescription'),
   /* Never index a setup screen, and never cache it. */
   robots: { index: false, follow: false },
}

/**
 * `/install`
 *
 * Public only for as long as the deployment is not installed: a completed
 * installation redirects to `/admin/login` here, and every install API repeats
 * the check on its own.
 */
export default async function InstallPage() {
   const gate = await wizardGate()

   if (gate.state === 'installed') redirect('/admin/login')

   let mailPasswordStored = false
   if (gate.state === 'wizard') {
      try {
         const stored = await prisma.mailSetting.findUnique({
            where: { id: MAIL_SETTING_ID },
            select: { passwordEncrypted: true },
         })
         mailPasswordStored = Boolean(stored?.passwordEncrypted)
      } catch {
         /* The wizard asks for the password; nothing else changes. */
         mailPasswordStored = false
      }

      return (
         <main className="min-h-screen bg-background">
            <InstallWizard
               unavailable={null}
               version={APP_VERSION}
               mailPasswordStored={mailPasswordStored}
            />
         </main>
      )
   }

   return (
      <main className="min-h-screen bg-background">
         <InstallWizard
            unavailable={
               gate.reason === 'schema_not_applied'
                  ? 'schema_not_applied'
                  : 'database_unreachable'
            }
            version={APP_VERSION}
            mailPasswordStored={false}
         />
      </main>
   )
}
