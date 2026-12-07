'use client'

import { AdminPageHeader } from '@/components/admin/shared/page-header'
import messages from '@/message/fa.json'
import { createTranslator, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'react-hot-toast'

interface Draft {
   title: string
   rate: string
   priority: string
   appliesToShipping: boolean
}

interface SubmitEvent {
   preventDefault: () => void
}

const taxStaticT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminTax',
})
const commonStaticT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})

const MESSAGES: Record<string, string> = {
   TAX_RATE_SAVE_FAILED: taxStaticT('errSaveFailed'),
   INVALID_TAX_RATE: taxStaticT('errInvalid'),
   TAX_RATE_NOT_FOUND: taxStaticT('errNotFound'),
}

const messageFor = (code: string, fallback: string) =>
   MESSAGES[code] ?? fallback

function submitLabel(saving: boolean, editingId: string) {
   if (saving) return taxStaticT('saving')
   return editingId ? commonStaticT('saveChanges') : taxStaticT('addRate')
}

const emptyDraft: Draft = {
   title: '',
   rate: '',
   priority: '0',
   appliesToShipping: true,
}

const inputClass =
   'w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-primary'

export interface TaxFormData {
   id: string
   title: string
   rate: number
   appliesToShipping: boolean
   priority: number
}

export function TaxForm({
   initialData,
}: Readonly<{ initialData?: TaxFormData }>) {
   const t = useTranslations('adminTax')
   const commonT = useTranslations('common')
   const router = useRouter()
   const editingId = initialData?.id ?? ''
   const [draft, setDraft] = useState<Draft>(
      initialData
         ? {
              title: initialData.title,
              /* The API stores a fraction; the form edits a percentage, so
                 `0.09` shows as `9`. Rounded because `0.07 * 100` is
                 `7.000000000000001` in binary floating point, which a number
                 input renders verbatim. */
              rate: String(Math.round(initialData.rate * 100 * 100) / 100),
              priority: String(initialData.priority),
              appliesToShipping: initialData.appliesToShipping,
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
         title: draft.title.trim(),
         rate: Math.round(Number(draft.rate) * 100) / 10_000,
         priority: Number(draft.priority || 0),
         appliesToShipping: draft.appliesToShipping,
         ...(editingId ? {} : { isActive: true }),
      }

      try {
         const response = await fetch(
            editingId ? `/api/admin/tax-rates/${editingId}` : '/api/admin/tax-rates',
            {
               method: editingId ? 'PATCH' : 'POST',
               headers: { 'content-type': 'application/json' },
               body: JSON.stringify(payload),
            }
         )
         const result = await response.json()
         if (!response.ok) throw new Error(result.message || 'TAX_RATE_SAVE_FAILED')
         toast.success(t('savedSuccess'))
         router.push('/admin/tax')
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
            title={editingId ? t('editRate') : t('addRate')}
            backHref="/admin/tax"
            backLabel={t('title')}
         />
         <p
            role="note"
            className="rounded-lg border border-chart-5/60 bg-secondary/40 p-3 text-sm leading-7 text-secondary-foreground dark:border-chart-5/40 dark:bg-brand-ink/30 dark:text-secondary"
         >
            {t('multiRateNotice')}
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
               <label className="space-y-1 text-sm sm:col-span-2">
                  <span>{t('displayTitleLabel')}</span>
                  <input
                     className={inputClass}
                     required
                     minLength={2}
                     maxLength={80}
                     value={draft.title}
                     onChange={(event) => {
                        setDraft({ ...draft, title: event.target.value })
                     }}
                  />
               </label>
               <label className="space-y-1 text-sm">
                  <span>{t('rateLabel')}</span>
                  <input
                     className={inputClass}
                     type="number"
                     min="0"
                     max="100"
                     step="0.01"
                     required
                     value={draft.rate}
                     onChange={(event) => {
                        setDraft({ ...draft, rate: event.target.value })
                     }}
                  />
               </label>
               <label className="space-y-1 text-sm">
                  <span>{t('priorityLabel')}</span>
                  <input
                     className={inputClass}
                     type="number"
                     min="0"
                     step="1"
                     value={draft.priority}
                     onChange={(event) => {
                        setDraft({ ...draft, priority: event.target.value })
                     }}
                  />
               </label>
               <label className="flex items-center gap-3 text-sm sm:col-span-2">
                  <input
                     type="checkbox"
                     checked={draft.appliesToShipping}
                     onChange={(event) => {
                        setDraft({
                           ...draft,
                           appliesToShipping: event.target.checked,
                        })
                     }}
                     className="size-4 accent-primary"
                  />
                  {t('appliesToShippingLabel')}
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
                     href="/admin/tax"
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
