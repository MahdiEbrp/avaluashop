'use client'

import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { parseAllowedCities } from '@/lib/shipping'
import messages from '@/message/fa.json'
import { createTranslator, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'react-hot-toast'

interface Draft {
   code: string
   title: string
   description: string
   type: 'FlatRate' | 'Free' | 'FreeAbove'
   amount: string
   freeAbove: string
   sortOrder: string
   allowedCities: string
}

interface SubmitEvent {
   preventDefault: () => void
}

const shippingStaticT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminShipping',
})
const commonStaticT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})

/* The API answers with stable codes; the operator reads Persian. */
const MESSAGES: Record<string, string> = {
   SHIPPING_METHOD_SAVE_FAILED: shippingStaticT('errSaveFailed'),
   INVALID_SHIPPING_METHOD: shippingStaticT('errInvalid'),
   SHIPPING_METHOD_CODE_EXISTS: shippingStaticT('errCodeExists'),
   SHIPPING_METHOD_NOT_FOUND: shippingStaticT('errNotFound'),
   FREE_THRESHOLD_REQUIRED: shippingStaticT('errThresholdRequired'),
   FREE_THRESHOLD_NOT_APPLICABLE: shippingStaticT('errThresholdNotApplicable'),
   CARRIER_RATE_UNAVAILABLE: shippingStaticT('errCarrierUnavailable'),
}

const messageFor = (code: string, fallback: string) =>
   MESSAGES[code] ?? fallback

function submitLabel(saving: boolean, editingId: string) {
   if (saving) return shippingStaticT('saving')
   return editingId
      ? commonStaticT('saveChanges')
      : shippingStaticT('addMethod')
}

const emptyDraft: Draft = {
   code: '',
   title: '',
   description: '',
   type: 'FlatRate',
   amount: '0',
   freeAbove: '',
   sortOrder: '0',
   allowedCities: '',
}

const inputClass =
   'w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-primary'

export interface ShippingFormData {
   id: string
   code: string
   title: string
   description: string | null
   type: Draft['type']
   amount: number
   freeAbove: number | null
   sortOrder: number
   allowedCities: string[]
}

export function ShippingForm({
   initialData,
}: Readonly<{ initialData?: ShippingFormData }>) {
   const t = useTranslations('adminShipping')
   const commonT = useTranslations('common')
   const router = useRouter()
   const editingId = initialData?.id ?? ''
   const [draft, setDraft] = useState<Draft>(
      initialData
         ? {
              code: initialData.code,
              title: initialData.title,
              description: initialData.description ?? '',
              type: initialData.type,
              amount: String(initialData.amount),
              freeAbove:
                 initialData.freeAbove == null
                    ? ''
                    : String(initialData.freeAbove),
              sortOrder: String(initialData.sortOrder),
              allowedCities: initialData.allowedCities.join(', '),
           }
         : emptyDraft
   )
   const [saving, setSaving] = useState(false)
   const [message, setMessage] = useState('')

   async function save(event: SubmitEvent) {
      event.preventDefault()
      setSaving(true)
      setMessage('')

      const payload = {
         code: draft.code.trim().toLowerCase(),
         title: draft.title.trim(),
         description: draft.description.trim() || null,
         type: draft.type,
         amount: Number(draft.amount || 0),
         freeAbove: draft.type === 'FreeAbove' ? Number(draft.freeAbove) : null,
         sortOrder: Number(draft.sortOrder || 0),
         ...(editingId ? {} : { isActive: true }),
         allowedCities: parseAllowedCities(draft.allowedCities),
      }

      try {
         const response = await fetch(
            editingId
               ? `/api/admin/shipping-methods/${editingId}`
               : '/api/admin/shipping-methods',
            {
               method: editingId ? 'PATCH' : 'POST',
               headers: { 'content-type': 'application/json' },
               body: JSON.stringify(payload),
            }
         )
         const result = await response.json()
         if (!response.ok)
            throw new Error(result.message || 'SHIPPING_METHOD_SAVE_FAILED')
         toast.success(t('savedSuccess'))
         router.push('/admin/shipping')
         router.refresh()
      } catch (error_) {
         setMessage(
            messageFor(
               error_ instanceof Error ? error_.message : '',
               t('errSaveFailed')
            )
         )
      } finally {
         setSaving(false)
      }
   }

   return (
      <main className="space-y-4 py-5 sm:py-6" dir="rtl">
         <AdminPageHeader
            title={editingId ? t('editMethod') : t('addMethod')}
            backHref="/admin/shipping"
            backLabel={t('title')}
         />
         <p
            role="note"
            className="rounded-lg border border-chart-5/60 bg-secondary/40 p-3 text-sm leading-7 text-secondary-foreground dark:border-chart-5/40 dark:bg-brand-ink/30 dark:text-secondary"
         >
            {t('manualOnlyNotice')}
         </p>
         {message && (
            <p role="alert" className="rounded-lg border p-3 text-sm">
               {message}
            </p>
         )}
         <section className="scroll-mt-6 rounded-xl border border-border bg-card p-5">
            <form
               onSubmit={(event) => {
                  void save(event)
               }}
               className="grid gap-4 sm:grid-cols-2"
            >
               <label className="space-y-1 text-sm">
                  <span>{t('codeLabel')}</span>
                  <input
                     className={inputClass}
                     required
                     pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                     value={draft.code}
                     onChange={(event) => {
                        setDraft({ ...draft, code: event.target.value })
                     }}
                  />
               </label>
               <label className="space-y-1 text-sm">
                  <span>{t('displayTitleLabel')}</span>
                  <input
                     className={inputClass}
                     required
                     minLength={2}
                     maxLength={100}
                     value={draft.title}
                     onChange={(event) => {
                        setDraft({ ...draft, title: event.target.value })
                     }}
                  />
               </label>
               <label className="space-y-1 text-sm">
                  <span>{t('typeLabel')}</span>
                  <select
                     className={inputClass}
                     value={draft.type}
                     onChange={(event) => {
                        setDraft({
                           ...draft,
                           type: event.target.value as Draft['type'],
                        })
                     }}
                  >
                     <option value="FlatRate">{t('typeFlatRate')}</option>
                     <option value="Free">{t('typeFree')}</option>
                     <option value="FreeAbove">{t('typeFreeAbove')}</option>
                  </select>
               </label>
               <label className="space-y-1 text-sm">
                  <span>{t('amountLabel')}</span>
                  <input
                     className={inputClass}
                     type="number"
                     min="0"
                     step="1"
                     value={draft.amount}
                     disabled={draft.type === 'Free'}
                     onChange={(event) => {
                        setDraft({ ...draft, amount: event.target.value })
                     }}
                  />
               </label>
               {draft.type === 'FreeAbove' && (
                  <label className="space-y-1 text-sm">
                     <span>{t('freeAboveLabel')}</span>
                     <input
                        className={inputClass}
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={draft.freeAbove}
                        onChange={(event) => {
                           setDraft({ ...draft, freeAbove: event.target.value })
                        }}
                     />
                  </label>
               )}
               <label className="space-y-1 text-sm">
                  <span>{t('sortOrderLabel')}</span>
                  <input
                     className={inputClass}
                     type="number"
                     min="0"
                     step="1"
                     value={draft.sortOrder}
                     onChange={(event) => {
                        setDraft({ ...draft, sortOrder: event.target.value })
                     }}
                  />
               </label>
               <label className="space-y-1 text-sm sm:col-span-2">
                  <span>{t('allowedCitiesLabel')}</span>
                  <input
                     className={inputClass}
                     value={draft.allowedCities}
                     onChange={(event) => {
                        setDraft({
                           ...draft,
                           allowedCities: event.target.value,
                        })
                     }}
                     placeholder={t('allowedCitiesPlaceholder')}
                  />
               </label>
               <label className="space-y-1 text-sm sm:col-span-2">
                  <span>{t('descriptionLabel')}</span>
                  <input
                     className={inputClass}
                     value={draft.description}
                     onChange={(event) => {
                        setDraft({ ...draft, description: event.target.value })
                     }}
                     maxLength={500}
                  />
               </label>
               <div className="flex gap-2 sm:col-span-2">
                  <button
                     type="submit"
                     disabled={saving}
                     className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                  >
                     {submitLabel(saving, editingId)}
                  </button>
                  <Link
                     href="/admin/shipping"
                     className="rounded-lg border px-5 py-2 text-sm"
                  >
                     {commonT('cancel')}
                  </Link>
               </div>
            </form>
         </section>
      </main>
   )
}
