'use client'

import { FiltersCard } from '@/components/admin/filters-card'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import { useSyncedState } from '@/hooks/use-synced-state'
import { editableMethodType, parseAllowedCities } from '@/lib/shipping'
import messages from '@/message/fa.json'
import {
   CheckCircle2Icon,
   PackageIcon,
   PlusIcon,
   TruckIcon,
   XCircleIcon,
} from 'lucide-react'
import { createTranslator, useTranslations } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useState } from 'react'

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
   return (
      <Suspense>
         <ShippingContent />
      </Suspense>
   )
}

function ShippingContent() {
   const t = useTranslations('adminShipping')
   const commonT = useTranslations('common')
   const router = useRouter()
   const params = useSearchParams()
   const urlQuery = params.get('q') ?? ''
   const [query, setQuery] = useSyncedState(urlQuery)
   const status = params.get('status') ?? ''
   const type = params.get('type') ?? ''
   const activeCount =
      Number(Boolean(urlQuery)) +
      Number(status === 'active' || status === 'inactive') +
      Number(
         ['FlatRate', 'Free', 'FreeAbove', 'CarrierCalculated'].includes(type)
      )
   const [methods, setMethods] = useState<Method[]>([])
   const [draft, setDraft] = useState<Draft>(emptyDraft)
   const [editingId, setEditingId] = useState('')
   const [loading, setLoading] = useState(true)
   const [saving, setSaving] = useState(false)
   const [message, setMessage] = useState('')
   const [error, setError] = useState(false)

   const filtered = methods.filter((method) => {
      const matchesQuery = `${method.title} ${method.code}`
         .toLocaleLowerCase()
         .includes(urlQuery.trim().toLocaleLowerCase())
      const matchesStatus =
         (status !== 'active' && status !== 'inactive') ||
         method.isActive === (status === 'active')
      const matchesType =
         !['FlatRate', 'Free', 'FreeAbove', 'CarrierCalculated'].includes(
            type
         ) || method.type === type
      return matchesQuery && matchesStatus && matchesType
   })
   const rawPage = Number(params.get('page'))
   const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
   const totalPages = Math.max(1, Math.ceil(filtered.length / 12))
   const visible = filtered.slice((page - 1) * 12, page * 12)
   const activeMethods = methods.filter((method) => method.isActive).length
   const nf = new Intl.NumberFormat('fa-IR')

   function updateUrl(changes: Record<string, string>) {
      const next = new URLSearchParams(params.toString())
      for (const [key, value] of Object.entries(changes)) {
         if (value) next.set(key, value)
         else next.delete(key)
      }
      const search = next.toString()
      router.push(search ? `/admin/shipping?${search}` : '/admin/shipping')
   }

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
      <main className="space-y-4 py-5 sm:py-6" dir="rtl">
         <AdminPageHeader
            title={t('title')}
            description={t('subtitle')}
            actions={
               <Button asChild>
                  <a href="#shipping-form">
                     <PlusIcon className="me-2 h-4 w-4" aria-hidden="true" />
                     {t('addMethod')}
                  </a>
               </Button>
            }
         />
         <AdminStats
            items={[
               {
                  id: 'total',
                  label: t('statsTotal'),
                  value: nf.format(methods.length),
                  icon: TruckIcon,
               },
               {
                  id: 'active',
                  label: t('statsActive'),
                  value: nf.format(activeMethods),
                  tone: 'success',
                  icon: CheckCircle2Icon,
               },
               {
                  id: 'inactive',
                  label: t('statsInactive'),
                  value: nf.format(methods.length - activeMethods),
                  icon: XCircleIcon,
               },
               {
                  id: 'orders',
                  label: t('statsOrders'),
                  value: nf.format(
                     methods.reduce(
                        (sum, method) => sum + (method._count?.orders ?? 0),
                        0
                     )
                  ),
                  icon: PackageIcon,
               },
            ]}
         />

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

         <section
            id="shipping-form"
            className="scroll-mt-6 rounded-xl border border-border bg-card p-5"
         >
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

         <FiltersCard title={t('filtersTitle')} activeCount={activeCount}>
            <form
               className="grid gap-3 sm:grid-cols-3"
               onSubmit={(event) => {
                  event.preventDefault()
                  updateUrl({ q: query.trim(), page: '' })
               }}
            >
               <label className="space-y-1 text-sm">
                  <span>{t('filterSearch')}</span>
                  <input
                     className={inputClass}
                     value={query}
                     onChange={(event) => {
                        setQuery(event.target.value)
                     }}
                  />
               </label>
               <label className="space-y-1 text-sm">
                  <span>{t('filterStatus')}</span>
                  <select
                     className={inputClass}
                     value={status}
                     onChange={(event) => {
                        updateUrl({ status: event.target.value, page: '' })
                     }}
                  >
                     <option value="">{t('filterAll')}</option>
                     <option value="active">{t('active')}</option>
                     <option value="inactive">{t('inactive')}</option>
                  </select>
               </label>
               <label className="space-y-1 text-sm">
                  <span>{t('filterType')}</span>
                  <select
                     className={inputClass}
                     value={type}
                     onChange={(event) => {
                        updateUrl({ type: event.target.value, page: '' })
                     }}
                  >
                     <option value="">{t('filterAllTypes')}</option>
                     <option value="FlatRate">{t('typeFlatRate')}</option>
                     <option value="Free">{t('typeFree')}</option>
                     <option value="FreeAbove">{t('typeFreeAbove')}</option>
                     <option value="CarrierCalculated">
                        {t('typeCarrier')}
                     </option>
                  </select>
               </label>
               <div className="flex gap-2 sm:col-span-3">
                  <Button type="submit" size="sm">
                     {t('applyFilters')}
                  </Button>
                  <Button
                     type="button"
                     size="sm"
                     variant="outline"
                     onClick={() => {
                        setQuery('')
                        router.push('/admin/shipping')
                     }}
                  >
                     {t('clearFilters')}
                  </Button>
               </div>
            </form>
         </FiltersCard>
         <section className="space-y-3">
            <h2 className="text-lg font-semibold">
               {t('registeredHeading', { count: filtered.length })}
            </h2>
            {loading && (
               <p className="text-sm text-muted-foreground">{t('loading')}</p>
            )}
            {!loading && filtered.length === 0 && (
               <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                  {activeCount ? t('noMatches') : t('empty')}
               </p>
            )}
            {!loading && visible.length > 0 && (
               <div className="overflow-hidden rounded-xl border border-border bg-card">
                  <div
                     aria-hidden="true"
                     className="hidden grid-cols-5 gap-3 bg-secondary/50 px-4 py-3 text-2xs font-semibold text-muted-foreground md:grid"
                  >
                     <span>{t('columnMethod')}</span>
                     <span>{t('columnPrice')}</span>
                     <span>{t('columnCities')}</span>
                     <span>{t('columnOrders')}</span>
                     <span>{t('columnActions')}</span>
                  </div>
                  <div className="divide-y divide-border">
                     {visible.map((method) => (
                        <article
                           key={method.id}
                           className="grid gap-3 p-4 transition-colors hover:bg-muted/30 md:grid-cols-5 md:items-center"
                        >
                           <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                 <h3 className="font-semibold">
                                    {method.title}
                                 </h3>
                                 <span className="rounded-full border px-2 py-0.5 text-xs">
                                    {method.isActive
                                       ? t('active')
                                       : t('inactive')}
                                 </span>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                 {method.code} · {methodLabel(method.type)}
                              </p>
                           </div>
                           <p className="text-sm">{priceLabel(method)}</p>
                           <p className="text-xs text-muted-foreground">
                              {method.allowedCities.length > 0
                                 ? method.allowedCities.join(
                                      commonT('listSeparator')
                                   )
                                 : t('allCities')}{' '}
                              <span className="md:hidden">
                                 ·{' '}
                                 {t('relatedOrders', {
                                    count: method._count?.orders ?? 0,
                                 })}
                              </span>
                           </p>
                           <p className="hidden text-sm text-muted-foreground md:block">
                              {t('relatedOrders', {
                                 count: method._count?.orders ?? 0,
                              })}
                           </p>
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
                                 {method.isActive
                                    ? t('deactivate')
                                    : t('activate')}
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
                  </div>
               </div>
            )}
            <div className="flex items-center justify-between text-sm">
               <span className="text-muted-foreground">
                  {t('pageOf', {
                     page: nf.format(page),
                     totalPages: nf.format(totalPages),
                  })}
               </span>
               <div className="flex gap-2">
                  <Button
                     variant="outline"
                     size="sm"
                     disabled={page <= 1}
                     onClick={() => {
                        updateUrl({ page: String(page - 1) })
                     }}
                  >
                     {commonT('previous')}
                  </Button>
                  <Button
                     variant="outline"
                     size="sm"
                     disabled={page >= totalPages}
                     onClick={() => {
                        updateUrl({ page: String(page + 1) })
                     }}
                  >
                     {commonT('next')}
                  </Button>
               </div>
            </div>
         </section>

         <aside className="rounded-lg border p-4 text-sm leading-7 text-muted-foreground">
            {t('carrierNotice')}
         </aside>
      </main>
   )
}
