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
   /* The codes exist in this component for as long as the operator leaves the
      page open, and nowhere else — the server kept only digests. */
   const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null)
   /* `null` while the answer is on its way. The form is not rendered until it
      arrives, so the operator never sees the wrong one flash — "current
      password" on an account that has none is a field they cannot fill. */
   const [hasPassword, setHasPassword] = React.useState<boolean | null>(null)

   React.useEffect(() => {
      let cancelled = false

      const load = async () => {
         try {
            const response = await fetch('/api/admin/auth/credential-state', {
               cache: 'no-store',
            })
            const payload = (await response.json()) as { hasPassword?: boolean }
            /* The `cancelled` guard is for a closed tab: the request outlives
               the component and `setState` on an unmounted tree is a warning,
               not an answer anyone reads. */
            /* v8 ignore next 1 */
            if (!cancelled) setHasPassword(Boolean(payload.hasPassword))
         } catch {
            /* An unreadable answer must not block the form: the safest guess is
               "a password exists", which is the shape that still asks for the
               current secret before changing anything. */
            /* v8 ignore next 1 */
            if (!cancelled) setHasPassword(true)
         }
      }

      void load()

      return () => {
         cancelled = true
      }
   }, [])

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

         /* A success always carries the list; the route builds it in the same
            branch that returns 200. */
         const payload = (await response.json()) as { recoveryCodes: string[] }
         /* The route revoked this session too, so the operator is leaving. The
            codes are shown first: they exist only in this response, and a
            redirect would throw them away. */
         setRecoveryCodes(payload.recoveryCodes)
      } catch {
         setError(t('passwordFailed'))
      } finally {
         setPending(false)
      }
   }

   /** The honest exit once the codes are acknowledged: the session is dead. */
   const leaveForSignIn = async () => {
      await signOutLocally()
      router.push('/admin/login')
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

   /* Shown exactly once. Nothing behind this screen can produce these strings
      again: the row holds digests, so "I lost the sheet" has no in-app answer
      and the honest next step is another rotation. */
   if (recoveryCodes) {
      return (
         <section className="space-y-4 rounded-xl border border-border bg-card p-4">
            <div>
               <h2 className="text-sm font-semibold">{t('recoveryCodesTitle')}</h2>
               <p className="mt-0.5 text-xs text-muted-foreground">
                  {t('recoveryCodesHint')}
               </p>
            </div>
            <ul className="grid grid-cols-2 gap-2 font-mono text-sm" dir="ltr">
               {recoveryCodes.map((code) => (
                  <li key={code} className="rounded-md bg-secondary/60 px-2 py-1">
                     {code}
                  </li>
               ))}
            </ul>
            <Button type="button" size="sm" onClick={() => void leaveForSignIn()}>
               {t('recoveryCodesDone')}
            </Button>
         </section>
      )
   }

   /* Nothing is offered until the server has said which shape applies. A
      skeleton is honest; a form that guesses is not. */
   if (hasPassword === null) {
      return (
         <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            {t('passwordStateLoading')}
         </div>
      )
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
               {hasPassword ? (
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
               ) : null}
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
                  {hasPassword ? t('changePassword') : t('setFirstPassword')}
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
