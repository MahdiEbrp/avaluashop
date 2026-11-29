'use client'

import { editableMethodType, parseAllowedCities } from '@/lib/shipping'
import messages from '@/message/fa.json'
import { createTranslator, useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'

interface Method {
   id: string
   code: string
   title: string
   description: string | null
   type: 'FlatRate' | 'Free' | 'FreeAbove' | 'CarrierCalculated'
   amount: number
   freeAbove: number | null
   isActive: boolean
   sortOrder: number
   allowedCities: string[]
   _count?: { orders: number }
}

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
   SHIPPING_METHODS_READ_FAILED: shippingStaticT('errReadFailed'),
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
const methodLabel = (type: Method['type']) =>
   ({
      FlatRate: shippingStaticT('typeFlatRate'),
      Free: shippingStaticT('typeFree'),
      FreeAbove: shippingStaticT('typeFreeAbove'),
      CarrierCalculated: shippingStaticT('typeCarrier'),
   })[type]

function priceLabel(method: Method) {
   if (method.type === 'Free') return shippingStaticT('free')
   if (method.type === 'FreeAbove') {
      return shippingStaticT('freeAboveSummary', {
         threshold: (method.freeAbove ?? 0).toLocaleString('fa-IR'),
         amount: method.amount.toLocaleString('fa-IR'),
      })
   }
   return commonStaticT('toman', {
      amount: method.amount.toLocaleString('fa-IR'),
   })
}

export default function ShippingPage() {
   const t = useTranslations('adminShipping')
   const commonT = useTranslations('common')
   const [methods, setMethods] = useState<Method[]>([])
   const [draft, setDraft] = useState<Draft>(emptyDraft)
   const [editingId, setEditingId] = useState('')
   const [loading, setLoading] = useState(true)
   const [saving, setSaving] = useState(false)
   const [message, setMessage] = useState('')
   const [error, setError] = useState(false)

   const load = useCallback(async () => {
      setLoading(true)
      try {
         const response = await fetch('/api/admin/shipping-methods', {
            cache: 'no-store',
         })
         const data = await response.json()
         if (!response.ok)
            throw new Error(data.message || 'SHIPPING_METHODS_READ_FAILED')
         setMethods(data)
         setError(false)
      } catch (error_) {
         setMessage(
            messageFor(
               error_ instanceof Error ? error_.message : '',
               t('errReadFailed')
            )
         )
         setError(true)
      } finally {
         setLoading(false)
      }
   }, [t])

   useEffect(() => {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch; load() owns its own loading flag
      void load()
   }, [load])

   function resetForm() {
      setDraft(emptyDraft)
      setEditingId('')
   }

   async function save(event: SubmitEvent) {
      event.preventDefault()
      setSaving(true)
      setMessage('')
      setError(false)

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
         setMessage(t('savedSuccess'))
         resetForm()
         await load()
      } catch (error_) {
         setMessage(
            messageFor(
               error_ instanceof Error ? error_.message : '',
               t('errSaveFailed')
            )
         )
         setError(true)
      } finally {
         setSaving(false)
      }
   }

   function edit(method: Method) {
      setEditingId(method.id)
      setDraft({
         code: method.code,
         title: method.title,
         description: method.description ?? '',
         type: editableMethodType(method.type),
         amount: String(method.amount),
         freeAbove: method.freeAbove == null ? '' : String(method.freeAbove),
         sortOrder: String(method.sortOrder),
         allowedCities: method.allowedCities.join(', '),
      })
   }

   async function toggle(method: Method) {
      try {
         const response = await fetch(
            `/api/admin/shipping-methods/${method.id}`,
            {
               method: 'PATCH',
               headers: { 'content-type': 'application/json' },
               body: JSON.stringify({ isActive: !method.isActive }),
            }
         )
         if (!response.ok) throw new Error('SHIPPING_METHOD_SAVE_FAILED')
         await load()
      } catch {
         setMessage(t('errToggleFailed'))
         setError(true)
      }
   }

   async function disable(method: Method) {
      if (!globalThis.confirm(t('confirmDisable'))) return
      try {
         const response = await fetch(
            `/api/admin/shipping-methods/${method.id}`,
            { method: 'DELETE' }
         )
         if (!response.ok) throw new Error('SHIPPING_METHOD_SAVE_FAILED')
         setMessage(t('disabledSuccess'))
         await load()
      } catch {
         setMessage(t('errDisableFailed'))
         setError(true)
      }
   }

   return (
      <main className="my-6 space-y-6" dir="rtl">
         <header>
            <p className="text-sm text-muted-foreground">
               {t('storeManagement')}
            </p>
            <h1 className="mt-1 text-2xl font-bold">{t('title')}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
               {t('subtitle')}
            </p>
         </header>

         {/* Live carrier pricing is not connected: the operator must know that
             every method here is a hand-entered rate, or they will wait for a
             quote the shop cannot produce. */}
         <p
            role="note"
            className="rounded-lg border border-chart-5/60 bg-secondary/40 p-3 text-sm leading-7 text-secondary-foreground dark:border-chart-5/40 dark:bg-brand-ink/30 dark:text-secondary"
         >
            {t('manualOnlyNotice')}
         </p>

         {message && (
            <p
               role={error ? 'alert' : 'status'}
               className="rounded-lg border p-3 text-sm"
            >
               {message}
            </p>
         )}

         <section className="rounded-xl border p-5">
            <h2 className="mb-4 text-lg font-semibold">
               {editingId ? t('editMethod') : t('addMethod')}
            </h2>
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
                  {editingId && (
                     <button
                        type="button"
                        onClick={resetForm}
                        className="rounded-lg border px-5 py-2 text-sm"
                     >
                        {commonT('cancel')}
                     </button>
                  )}
               </div>
            </form>
         </section>

         <section className="space-y-3">
            <h2 className="text-lg font-semibold">
               {t('registeredHeading', { count: methods.length })}
            </h2>
            {loading && (
               <p className="text-sm text-muted-foreground">{t('loading')}</p>
            )}
            {!loading && methods.length === 0 && (
               <p className="rounded-lg border p-5 text-sm text-muted-foreground">
                  {t('empty')}
               </p>
            )}
            {!loading &&
               methods.length > 0 &&
               methods.map((method) => (
                  <article
                     key={method.id}
                     className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
                  >
                     <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                           <h3 className="font-semibold">{method.title}</h3>
                           <span className="rounded-full border px-2 py-0.5 text-xs">
                              {method.isActive ? t('active') : t('inactive')}
                           </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                           {method.code} · {methodLabel(method.type)}
                        </p>
                        <p className="text-sm">{priceLabel(method)}</p>
                        <p className="text-xs text-muted-foreground">
                           {method.allowedCities.length > 0
                              ? method.allowedCities.join(
                                   commonT('listSeparator')
                                )
                              : t('allCities')}{' '}
                           ·{' '}
                           {t('relatedOrders', {
                              count: method._count?.orders ?? 0,
                           })}
                        </p>
                     </div>
                     <div className="flex flex-wrap gap-2">
                        <button
                           type="button"
                           onClick={() => {
                              edit(method)
                           }}
                           disabled={method.type === 'CarrierCalculated'}
                           className="rounded-lg border px-3 py-2 text-xs disabled:opacity-40"
                        >
                           {t('edit')}
                        </button>
                        <button
                           type="button"
                           onClick={() => {
                              void toggle(method)
                           }}
                           className="rounded-lg border px-3 py-2 text-xs"
                        >
                           {method.isActive ? t('deactivate') : t('activate')}
                        </button>
                        <button
                           type="button"
                           onClick={() => {
                              void disable(method)
                           }}
                           disabled={!method.isActive}
                           className="rounded-lg border px-3 py-2 text-xs disabled:opacity-40"
                        >
                           {t('deleteStop')}
                        </button>
                     </div>
                  </article>
               ))}
         </section>

         <aside className="rounded-lg border p-4 text-sm leading-7 text-muted-foreground">
            {t('carrierNotice')}
         </aside>
      </main>
   )
}
