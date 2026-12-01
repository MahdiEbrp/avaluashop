import { isInstalled, readInstallationState } from '@/lib/install-state'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'

export const INSTALL_PATH = '/install'

/**
 * The storefront's installation gate.
 *
 * A deployment that has not been installed has no administrator, no SMTP
 * account and (usually) no catalogue, so every storefront page is a broken
 * experience. The layout that wraps the whole storefront calls this first and
 * sends the visitor to the wizard instead.
 *
 * Three deliberate properties:
 *
 *   - It runs on the *server*, against the database. No cookie, header or
 *     local-storage value can make the proxy — or this function — believe the
 *     store is installed.
 *   - An unreachable database or a missing schema also lands on `/install`,
 *     where the wizard shows a diagnostic instead of a form. Treating an
 *     outage as "not installed" is exactly the failure this must not have: it
 *     would let an operator create an administrator in a database that is
 *     about to be reseeded.
 *   - Once `InstallationState.completedAt` is set it is permanent, so the
 *     redirect only ever happens before the first installation.
 */
export async function requireInstallation(): Promise<void> {
   /* A render-time database read has to opt out of static prerendering; without
      this, `next build` would freeze the answer of a machine that has no
      database into the production build. */
   await connection()

   const snapshot = await readInstallationState()

   if (isInstalled(snapshot)) return

   redirect(INSTALL_PATH)
}

/**
 * What the wizard page should render.
 *
 * `POST /api/install/*` repeats the `installed` check server-side; the gate
 * here is a convenience, never the security boundary.
 */
export type WizardGate =
   | { state: 'wizard' }
   | { state: 'installed' }
   | { state: 'unavailable'; reason: string }

export async function wizardGate(): Promise<WizardGate> {
   await connection()

   const snapshot = await readInstallationState()

   if (isInstalled(snapshot)) return { state: 'installed' }

   if (snapshot.status === 'unavailable') {
      /* `readInstallationState` always names a reason for this state; the
         fallback keeps the type honest without inventing behaviour. */
      /* v8 ignore next 3 */
      return {
         state: 'unavailable',
         reason: snapshot.reason ?? 'database_unreachable',
      }
   }

   return { state: 'wizard' }
}
