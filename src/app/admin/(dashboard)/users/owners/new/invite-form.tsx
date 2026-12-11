'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { SYSTEM_ROLE_IDS } from '@/lib/permissions'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import * as React from 'react'
import { toast } from 'react-hot-toast'

/**
 * The invitation form: name, email, role — and nothing that resembles a
 * password field.
 *
 * The absence is the feature. An operator who wanted to set a password here
 * would find no input for it and no API field for it; the invited administrator
 * receives a 30-minute link and chooses their own.
 *
 * `role: owner` is offered only because the API enforces the primary-
 * administrator gate separately — if a non-primary administrator manages to
 * submit it, the route answers 403 and the form says so.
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
   roleId: string
}

const EMPTY: FormState = { name: '', email: '', roleId: 'admin' }

export function InviteAdminForm() {
   const t = useTranslations('adminUsers')
   const commonT = useTranslations('common')
   const router = useRouter()
   const [form, setForm] = React.useState<FormState>(EMPTY)
   const [errors, setErrors] = React.useState<Partial<Record<keyof FormState, string>>>({})
   const [pending, setPending] = React.useState(false)

   const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
      setForm((current) => ({ ...current, [key]: value }))
      setErrors((current) => ({ ...current, [key]: undefined }))
   }

   const submit = async (event: { preventDefault: () => void }) => {
      event.preventDefault()
      const nextErrors: Partial<Record<keyof FormState, string>> = {}
      if (!form.name.trim()) nextErrors.name = 'نام لازم است.'
      if (!form.email.trim()) nextErrors.email = 'ایمیل لازم است.'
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
               email: form.email,
               roleId: form.roleId,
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

         const { id } = (await response.json()) as { id: string }
         toast.success(t('inviteSent'))
         router.push(`/admin/users/owners/${id}`)
      } catch {
         toast.error(t('inviteFailed'))
      } finally {
         setPending(false)
      }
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
                  <span>
                     {t('colEmail')}
                     <span className="text-destructive"> *</span>
                  </span>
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
            {t('inviteNoPassword')}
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
