'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { Checkbox } from '@/components/admin/ui/checkbox'
import { contactSchema } from '@/lib/admin/user-contact'
import { CheckIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import * as React from 'react'
import { toast } from 'react-hot-toast'

/**
 * Three steps to create a customer.
 *
 * The steps are ordered by how much they cost to redo: identity first (a typo
 * here is the one that has to be fixed in the database later), then the
 * address, then consent. Nothing is submitted until the last step, so a
 * half-finished customer never exists.
 *
 * Validation is incremental per step rather than one schema over the whole
 * form. The contact rule is the shared `contactSchema`, so the "at least one of
 * email or phone" error appears where a form can render it — under the email
 * field — instead of only coming back from the API as a 400.
 */
const STEPS = ['identity', 'address', 'consent'] as const
type Step = (typeof STEPS)[number]

interface FormState {
   name: string
   email: string
   phone: string
   address: string
   city: string
   postalCode: string
   subscribeEmail: boolean
   subscribePhone: boolean
}

const EMPTY: FormState = {
   name: '',
   email: '',
   phone: '',
   address: '',
   city: '',
   postalCode: '',
   subscribeEmail: false,
   subscribePhone: false,
}

type StepErrors = Partial<Record<keyof FormState, string>>

function validateIdentity(form: FormState): StepErrors {
   const errors: StepErrors = {}
   if (!form.name.trim()) errors.name = 'نام لازم است.'
   const contact = contactSchema.safeParse({
      email: form.email,
      phone: form.phone,
   })
   if (contact.success) return errors
   /* `contactSchema` only ever reports against `email` and `phone` — the two
      fields it validates — so the path is used directly. A filter here would be
      a branch that no issue can take. */
   for (const issue of contact.error.issues) {
      const field = issue.path[0] as 'email' | 'phone'
      errors[field] = issue.message
   }
   return errors
}

function validateAddress(form: FormState): StepErrors {
   /* The address is optional as a whole, but a half-filled one is not: a street
      with no city is a row nobody can ship to. */
   if (!form.address.trim() && !form.city.trim()) return {}
   const errors: StepErrors = {}
   if (!form.address.trim()) errors.address = 'نشانی را کامل کنید.'
   if (!form.city.trim()) errors.city = 'شهر را وارد کنید.'
   return errors
}

/** Returns a map of field → message, empty when the step is valid. */
function validateStep(step: Step, form: FormState): StepErrors {
   if (step === 'identity') return validateIdentity(form)
   if (step === 'address') return validateAddress(form)
   return {}
}

/** The stepper's three visual states, as one string rather than a nested
    ternary inside the markup. */
function stepBadgeClass(isDone: boolean, isCurrent: boolean) {
   if (isDone) return 'bg-primary text-primary-foreground'
   if (isCurrent) return 'border-2 border-primary'
   return 'border border-border'
}

export function NewCustomerWizard() {
   const t = useTranslations('adminUsers')
   const commonT = useTranslations('common')
   const router = useRouter()
   const [step, setStep] = React.useState<Step>('identity')
   const [form, setForm] = React.useState<FormState>(EMPTY)
   const [errors, setErrors] = React.useState<
      Partial<Record<keyof FormState, string>>
   >({})
   const [pending, setPending] = React.useState(false)

   const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
      setForm((current) => ({ ...current, [key]: value }))
      setErrors((current) => ({ ...current, [key]: undefined }))
   }

   const stepIndex = STEPS.indexOf(step)

   const next = () => {
      const stepErrors = validateStep(step, form)
      if (Object.keys(stepErrors).length > 0) {
         setErrors(stepErrors)
         return
      }
      /* `next` is only ever wired to the non-final steps — the last one renders
         a submit instead — so the element after this one exists. Indexing the
         tuple says that; an `if` would be a branch no run reaches. */
      setStep(STEPS[stepIndex + 1])
   }

   const submit = async () => {
      const allErrors: StepErrors = {}
      for (const candidate of STEPS) Object.assign(allErrors, validateStep(candidate, form))
      /* Defensive: `next` validates each step before it lets the operator leave,
         so by the time this button is reachable every step has passed. The check
         stays because the guarantee lives in another function and a future edit
         there would otherwise post a half-filled customer. */
      /* v8 ignore next 9 */
      if (Object.keys(allErrors).length > 0) {
         setErrors(allErrors)
         /* Jump back to the step that owns the first error rather than leaving
            the operator on a page with nothing wrong on it. */
         const first = STEPS.find((candidate) =>
            Object.keys(validateStep(candidate, form)).length > 0
         )
         if (first) setStep(first)
         return
      }

      setPending(true)
      try {
         const response = await fetch('/api/admin/users', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
               name: form.name,
               email: form.email,
               phone: form.phone,
               ...(form.address.trim() || form.city.trim()
                  ? {
                       address: {
                          address: form.address,
                          city: form.city,
                          postalCode: form.postalCode || undefined,
                       },
                    }
                  : {}),
               subscribeEmail: form.subscribeEmail,
               subscribePhone: form.subscribePhone,
            }),
         })

         if (!response.ok) {
            const payload = (await response.json().catch(() => ({}))) as {
               message?: string
            }
            /* The machine codes the route sends, translated here rather than
               shown raw: an operator reading `EMAIL_TAKEN` learns nothing. */
            const known = ['EMAIL_TAKEN', 'PHONE_TAKEN', 'INVALID_USER']
            if (payload.message === 'EMAIL_TAKEN') {
               setErrors({ email: 'این ایمیل قبلاً ثبت شده است.' })
               /* Back to the step that owns the field, or the message is
                  rendered on a step that does not contain it. */
               setStep('identity')
            } else if (payload.message === 'PHONE_TAKEN') {
               setErrors({ phone: 'این شماره قبلاً ثبت شده است.' })
               setStep('identity')
            } else if (!known.includes(payload.message ?? '')) {
               toast.error(t('createFailed'))
            }
            return
         }

         const { id } = (await response.json()) as { id: string }
         toast.success(t('createSuccess'))
         router.push(`/admin/users/${id}`)
      } catch {
         toast.error(t('createFailed'))
      } finally {
         setPending(false)
      }
   }

   const field = (
      key: keyof FormState,
      label: string,
      options: { type?: string; required?: boolean; placeholder?: string } = {}
   ) => (
      <div className="space-y-1 text-sm">
         {/* The message is a sibling of the label, not a child: text inside
            `<label>` becomes part of the field's accessible name, so a
            validation message there renames the input instead of describing
            it. */}
         <label className="block space-y-1">
            <span>
               {label}
               {options.required ? (
                  <span className="text-destructive"> *</span>
               ) : null}
            </span>
            <Input
               type={options.type ?? 'text'}
               value={form[key] as string}
               placeholder={options.placeholder}
               aria-invalid={Boolean(errors[key])}
               aria-describedby={
                  errors[key] ? `error-${key}` : undefined
               }
               onChange={(event) => {
                  set(key, event.target.value as never)
               }}
            />
         </label>
         {errors[key] ? (
            <span
               id={`error-${key}`}
               className="block text-xs text-destructive"
            >
               {errors[key]}
            </span>
         ) : null}
      </div>
   )

   return (
      <div className="space-y-5">
         {/* The stepper is a list, not buttons: the steps are not navigable out
            of order, and a control that looks clickable and is not is worse
            than a label. */}
         <ol className="flex flex-wrap items-center gap-3 text-sm">
            {STEPS.map((candidate, index) => {
               const isDone = index < stepIndex
               const isCurrent = candidate === step
               return (
                  <li
                     key={candidate}
                     aria-current={isCurrent ? 'step' : undefined}
                     className={[
                        'flex items-center gap-2',
                        isCurrent
                           ? 'font-semibold text-foreground'
                           : 'text-muted-foreground',
                     ].join(' ')}
                  >
                     <span
                        className={[
                           'flex size-6 items-center justify-center rounded-full text-xs',
                           stepBadgeClass(isDone, isCurrent),
                        ].join(' ')}
                     >
                        {isDone ? <CheckIcon className="size-3.5" /> : index + 1}
                     </span>
                     {t(`step_${candidate}`)}
                  </li>
               )
            })}
         </ol>

         {step === 'identity' ? (
            <div className="grid gap-3 sm:grid-cols-2">
               {field('name', t('fullNameLabel'), {
                  required: true,
                  placeholder: t('fullNamePlaceholder'),
               })}
               {field('email', t('colEmail'), { type: 'email' })}
               {field('phone', t('colPhone'), {
                  placeholder: '۰۹۱۲۱۲۳۴۵۶۷',
               })}
            </div>
         ) : null}

         {step === 'address' ? (
            <div className="grid gap-3 sm:grid-cols-2">
               <div className="sm:col-span-2">
                  {field('address', t('addressLine'))}
               </div>
               {field('city', t('city'))}
               {field('postalCode', t('postalCode'))}
            </div>
         ) : null}

         {step === 'consent' ? (
            <div className="space-y-3 text-sm">
               <label className="flex items-center gap-2">
                  <Checkbox
                     checked={form.subscribeEmail}
                     onCheckedChange={(checked) => {
                        set('subscribeEmail', checked === true)
                     }}
                  />
                  {t('subscribeEmail')}
               </label>
               <label className="flex items-center gap-2">
                  <Checkbox
                     checked={form.subscribePhone}
                     onCheckedChange={(checked) => {
                        set('subscribePhone', checked === true)
                     }}
                  />
                  {t('subscribePhone')}
               </label>
               <p className="text-xs text-muted-foreground">{t('noPasswordNotice')}</p>
            </div>
         ) : null}

         <div className="flex justify-between border-t pt-3">
            <Button
               type="button"
               variant="ghost"
               onClick={() => {
                  if (stepIndex === 0) {
                     router.push('/admin/users')
                     return
                  }
                  /* Step zero cancelled above, so a previous step exists. */
                  setStep(STEPS[stepIndex - 1])
               }}
            >
               {stepIndex === 0 ? commonT('cancel') : commonT('previous')}
            </Button>
            {step === 'consent' ? (
               <Button type="button" disabled={pending} onClick={() => void submit()}>
                  {pending ? t('saving') : t('createCustomer')}
               </Button>
            ) : (
               <Button type="button" onClick={next}>
                  {commonT('next')}
               </Button>
            )}
         </div>
      </div>
   )
}
