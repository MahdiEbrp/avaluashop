'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { SYSTEM_ROLE_IDS } from '@/lib/permissions'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import * as React from 'react'
import { toast } from 'react-hot-toast'

/**
 * Creating an administrator: name, one way to reach them, a role, and a
 * password the operator types.
 *
 * The password field replaced an invitation-only flow because that flow needed
 * a working mailbox, and a deployment without one could not add an
 * administrator at all. What keeps the change safe is the response: the ten
 * one-time recovery codes are shown here, once, and only their digests reach
 * the database — so the operator who typed the password also holds the way back
 * in if it is forgotten.
 *
 * Clearing the password field is still a supported shape: the account is then
 * created unusable and a 30-minute link is mailed to the address, exactly as
 * before. E-mail or mobile is required either way — `contactSchema` enforces
 * "at least one", and the route answers per-field detail for the form.
 */
/* Typed as a literal map rather than a `Record<string, string>` so `next-intl`
   can check the keys at compile time — a bare string index turns every typo
   into a runtime miss that renders the key itself. */
const ROLE_LABELS = {
   owner: 'role_owner',
   admin: 'role_admin',
   sales: 'role_sales',
   catalog: 'role_catalog',
   support: 'role_support',
} as const

/* The options come from `SYSTEM_ROLE_IDS`, which is exactly the keys of
   `ROLE_LABELS` — so the lookup is total by construction and a fallback would
   be a branch no value can reach. */
type SystemRole = keyof typeof ROLE_LABELS

const roleLabelKey = (roleId: string) => ROLE_LABELS[roleId as SystemRole]

interface FormState {
   name: string
   email: string
   phone: string
   roleId: string
   password: string
}

const EMPTY: FormState = {
   name: '',
   email: '',
   phone: '',
   roleId: 'admin',
   password: '',
}

export function InviteAdminForm() {
   const t = useTranslations('adminUsers')
   const commonT = useTranslations('common')
   const router = useRouter()
   const [form, setForm] = React.useState<FormState>(EMPTY)
   const [errors, setErrors] = React.useState<Partial<Record<keyof FormState, string>>>({})
   const [pending, setPending] = React.useState(false)
   const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null)

   const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
      setForm((current) => ({ ...current, [key]: value }))
      setErrors((current) => ({ ...current, [key]: undefined }))
   }

   const submit = async (event: { preventDefault: () => void }) => {
      event.preventDefault()
      const nextErrors: Partial<Record<keyof FormState, string>> = {}
      if (!form.name.trim()) nextErrors.name = 'نام لازم است.'
      if (!form.email.trim() && !form.phone.trim()) {
         nextErrors.email = 'دست‌کم یکی از ایمیل یا شمارهٔ موبایل لازم است.'
      }
      if (Object.keys(nextErrors).length > 0) {
         setErrors(nextErrors)
         return
      }

      setPending(true)
      try {
         const response = await fetch('/api/admin/owners', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
               name: form.name,
               email: form.email.trim() || undefined,
               phone: form.phone.trim() || undefined,
               roleId: form.roleId,
               password: form.password || undefined,
            }),
         })

         if (!response.ok) {
            const payload = (await response.json().catch(() => ({}))) as {
               message?: string
            }
            switch (payload.message) {
               case 'ALREADY_ADMIN': {
                  setErrors({ email: 'این ایمیل از قبل دسترسی مدیریت دارد.' })
                  break
               }
               case 'EMAIL_TAKEN': {
                  setErrors({ email: 'این ایمیل برای یک مشتری ثبت شده است.' })
                  break
               }
               case 'PASSWORD_TOO_SHORT': {
                  setErrors({ password: t('passwordTooShort') })
                  break
               }
               case 'ROLE_TOO_HIGH': {
                  toast.error(t('roleTooHigh'))
                  break
               }
               case 'INVITE_DELIVERY_FAILED': {
                  toast.error(t('inviteDeliveryFailed'))
                  break
               }
               default: {
                  toast.error(t('inviteFailed'))
               }
            }
            return
         }

         const created = (await response.json()) as {
            id: string
            recoveryCodes?: string[]
         }

         /* The codes exist in this response and nowhere else — the operator
            leaves with them or re-creates the account. */
         if (created.recoveryCodes?.length) {
            setRecoveryCodes(created.recoveryCodes)
            return
         }

         toast.success(t('inviteSent'))
         router.push(`/admin/users/owners/${created.id}`)
      } catch {
         toast.error(t('inviteFailed'))
      } finally {
         setPending(false)
      }
   }

   if (recoveryCodes) {
      return (
         <div className="space-y-4">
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
            <div className="flex justify-end border-t pt-3">
               <Button
                  type="button"
                  onClick={() => {
                     router.push('/admin/users')
                  }}
               >
                  {t('recoveryCodesDone')}
               </Button>
            </div>
         </div>
      )
   }

   return (
      <form className="space-y-4" onSubmit={(event) => void submit(event)}>
         <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 text-sm">
               <label className="block space-y-1">
                  <span>
                     {t('fullNameLabel')}
                     <span className="text-destructive"> *</span>
                  </span>
                  <Input
                     value={form.name}
                     aria-invalid={Boolean(errors.name)}
                     onChange={(event) => {
                        set('name', event.target.value)
                     }}
                  />
               </label>
               {errors.name ? (
                  <span className="block text-xs text-destructive">{errors.name}</span>
               ) : null}
            </div>

            <div className="space-y-1 text-sm">
               <label className="block space-y-1">
                  <span>{t('colEmail')}</span>
                  <Input
                     type="email"
                     value={form.email}
                     aria-invalid={Boolean(errors.email)}
                     onChange={(event) => {
                        set('email', event.target.value)
                     }}
                  />
               </label>
               {errors.email ? (
                  <span className="block text-xs text-destructive">
                     {errors.email}
                  </span>
               ) : null}
            </div>

            <div className="space-y-1 text-sm">
               <label className="block space-y-1">
                  <span>{t('colPhone')}</span>
                  {/* No per-field error: the form's own rule is "one of the
                     two", which it reports under the email field, and the
                     route's own refusal for a bad number arrives as the
                     generic toast. */}
                  <Input
                     dir="ltr"
                     inputMode="tel"
                     value={form.phone}
                     onChange={(event) => {
                        set('phone', event.target.value)
                     }}
                  />
               </label>
            </div>

            <div className="space-y-1 text-sm">
               <label className="block space-y-1">
                  <span>{t('passwordLabel')}</span>
                  <Input
                     type="password"
                     dir="ltr"
                     autoComplete="new-password"
                     value={form.password}
                     aria-invalid={Boolean(errors.password)}
                     onChange={(event) => {
                        set('password', event.target.value)
                     }}
                  />
               </label>
               {errors.password ? (
                  <span className="block text-xs text-destructive">
                     {errors.password}
                  </span>
               ) : null}
            </div>

            <label className="space-y-1 text-sm">
               <span>{t('roleLabel')}</span>
               <select
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={form.roleId}
                  onChange={(event) => {
                     set('roleId', event.target.value)
                  }}
               >
                  {SYSTEM_ROLE_IDS.map((roleId) => (
                     <option key={roleId} value={roleId}>
                        {t(roleLabelKey(roleId))}
                     </option>
                  ))}
               </select>
            </label>
         </div>

         <p className="rounded-lg bg-secondary/50 p-3 text-xs text-muted-foreground">
            {t('createAdminPasswordHint')}
         </p>

         <div className="flex justify-end gap-2 border-t pt-3">
            <Button
               type="button"
               variant="ghost"
               onClick={() => {
                  router.push('/admin/users')
               }}
            >
               {commonT('cancel')}
            </Button>
            <Button type="submit" disabled={pending}>
               {pending ? t('sending') : t('sendInvite')}
            </Button>
         </div>
      </form>
   )
}
