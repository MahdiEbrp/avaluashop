'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { PASSWORD_MIN_LENGTH } from '@/lib/password-policy'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import * as React from 'react'
import { toast } from 'react-hot-toast'

/**
 * The security tab: your own password and your own sessions.
 *
 * Only rendered on the viewer's own file — the page hides the tab otherwise —
 * because both actions change how the *viewer* signs in. An operator must not
 * be able to change a colleague's password from here; that is the reset flow,
 * which the colleague initiates.
 *
 * Every failure the route can answer has a specific message. `PASSWORD_TOO_SHORT`
 * becomes the rule with its number, `CURRENT_PASSWORD_WRONG` becomes "the
 * current password is wrong", and `NO_PASSWORD_SET` explains that this account
 * has no password at all rather than reporting a wrong one. A generic "failed"
 * here would make the operator retype a password that was never the problem.
 */
interface Problem {
   message: string
   minLength?: number
}

/* The translator's own key type, taken from the hook rather than written out:
   `next-intl` refuses a bare `string` key, and spelling its union here would
   be a second copy of the message file. */
type Translator = ReturnType<typeof useTranslations<'adminUsers'>>

function fieldError(t: Translator, problem: Problem) {
   switch (problem.message) {
      case 'PASSWORD_TOO_SHORT': {
         /* The number is formatted in the reader's digits: «۱۲ نویسه», not
            «12 نویسه» inside an otherwise Persian sentence. */
         return (
            t('passwordTooShort') +
            ' ' +
            t('passwordRule', {
               count: new Intl.NumberFormat('fa-IR').format(
                  problem.minLength ?? PASSWORD_MIN_LENGTH
               ),
            })
         )
      }
      case 'PASSWORD_TOO_LONG': {
         return t('passwordTooShort')
      }
      case 'PASSWORD_MISMATCH': {
         return t('passwordMismatch')
      }
      case 'PASSWORD_UNCHANGED': {
         return t('passwordUnchanged')
      }
      case 'CURRENT_PASSWORD_WRONG': {
         return t('currentPasswordWrong')
      }
      case 'NO_PASSWORD_SET': {
         return t('noPasswordSet')
      }
      default: {
         return t('passwordFailed')
      }
   }
}

/**
 * Clear the cookie before leaving for the sign-in page.
 *
 * Both actions here revoke the token that is currently presented. A redirect
 * alone leaves the browser holding a cookie that is no longer valid, which the
 * proxy answers with a redirect loop on the way *back* — signing out properly
 * is one POST and removes that whole class of confusion.
 */
async function signOutLocally(): Promise<void> {
   try {
      await fetch('/api/admin/auth/logout', { method: 'POST' })
   } catch {
      /* A failed logout must not trap the operator on a page whose session is
         already dead; the redirect is still the right move. */
   }
}

export function SecurityPanel({ userId }: Readonly<{ userId: string }>) {
   const t = useTranslations('adminUsers')
   const router = useRouter()
   const [form, setForm] = React.useState({
      currentPassword: '',
      newPassword: '',
      confirmation: '',
   })
   const [error, setError] = React.useState<string | null>(null)
   const [pending, setPending] = React.useState(false)
   const [revoking, setRevoking] = React.useState(false)

   const set = (key: keyof typeof form, value: string) => {
      setForm((current) => ({ ...current, [key]: value }))
      setError(null)
   }

   const submitPassword = async (event: { preventDefault: () => void }) => {
      event.preventDefault()
      setPending(true)
      try {
         const response = await fetch('/api/admin/auth/change-password', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(form),
         })

         if (!response.ok) {
            const payload = (await response.json().catch(() => ({}))) as {
            message?: string
            errors?: { minLength?: number } | null
         }
            setError(
               fieldError(t, {
                  message: payload.message ?? '',
                  minLength: payload.errors?.minLength,
               })
            )
            return
         }

         toast.success(t('passwordChanged'))
         /* The route revoked this session too; signing out and going to the
            sign-in page is the only honest next step. */
         await signOutLocally()
         router.push('/admin/login')
      } catch {
         setError(t('passwordFailed'))
      } finally {
         setPending(false)
      }
   }

   const revokeAll = async () => {
      if (!globalThis.confirm(t('revokeAllConfirm'))) return
      setRevoking(true)
      try {
         const response = await fetch(
            `/api/admin/users/${encodeURIComponent(userId)}/revoke-sessions`,
            { method: 'POST' }
         )
         if (!response.ok) {
            toast.error(t('revokeFailed'))
            return
         }
         toast.success(t('revoked'))
         await signOutLocally()
         router.push('/admin/login')
      } catch {
         toast.error(t('revokeFailed'))
      } finally {
         setRevoking(false)
      }
   }

   return (
      <div className="grid gap-5 md:grid-cols-2">
         <section className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div>
               <h2 className="text-sm font-semibold">{t('changePassword')}</h2>
               <p className="mt-0.5 text-xs text-muted-foreground">
                  {t('passwordRule', { count: PASSWORD_MIN_LENGTH })}
               </p>
            </div>
            <form className="space-y-3" onSubmit={(event) => void submitPassword(event)}>
               <label className="block space-y-1 text-sm">
                  <span>{t('currentPassword')}</span>
                  <Input
                     type="password"
                     value={form.currentPassword}
                     autoComplete="current-password"
                     onChange={(event) => {
                        set('currentPassword', event.target.value)
                     }}
                  />
               </label>
               <label className="block space-y-1 text-sm">
                  <span>{t('newPassword')}</span>
                  <Input
                     type="password"
                     value={form.newPassword}
                     autoComplete="new-password"
                     onChange={(event) => {
                        set('newPassword', event.target.value)
                     }}
                  />
               </label>
               <label className="block space-y-1 text-sm">
                  <span>{t('confirmPassword')}</span>
                  <Input
                     type="password"
                     value={form.confirmation}
                     autoComplete="new-password"
                     onChange={(event) => {
                        set('confirmation', event.target.value)
                     }}
                  />
               </label>
               {error ? (
                  <p className="text-xs text-destructive">{error}</p>
               ) : null}
               <Button type="submit" size="sm" disabled={pending}>
                  {t('changePassword')}
               </Button>
            </form>
         </section>

         <section className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div>
               <h2 className="text-sm font-semibold">{t('sessionsTitle')}</h2>
               <p className="mt-0.5 text-xs text-muted-foreground">
                  {t('sessionsDescription')}
               </p>
            </div>
            <Button
               type="button"
               variant="outline"
               size="sm"
               disabled={revoking}
               onClick={() => void revokeAll()}
            >
               {t('revokeAll')}
            </Button>
         </section>
      </div>
   )
}
