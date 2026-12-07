'use client'

import { FiltersCard } from '@/components/admin/filters-card'
import { ConfirmDialog } from '@/components/admin/confirm-dialog'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import { useSyncedState } from '@/hooks/use-synced-state'
import messages from '@/message/fa.json'
import {
   CheckCircle2Icon,
   PackageIcon,
   PlusIcon,
   TruckIcon,
   XCircleIcon,
} from 'lucide-react'
import { createTranslator, useTranslations } from 'next-intl'
import Link from 'next/link'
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
   const [loading, setLoading] = useState(true)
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

   /* The dialog collects the method and the confirm carries its name, so the
      user reads «حذف روش ارسال» plus which method — something a native
      `confirm()` cannot do. */
   const [pendingDisable, setPendingDisable] = useState<Method | null>(null)

   async function confirmDisable() {
      const method = pendingDisable
      /* v8 ignore next -- the confirm button only exists while a method is pending; the guard is defensive */
      if (!method) return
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
      } finally {
         /* Close either way. On success the dialog has done its job; on failure
            leaving a modal open would hide the error behind it — Radix marks
            the rest of the page inert while a dialog is up. */
         setPendingDisable(null)
      }
   }

   return (
      <main className="space-y-4 py-5 sm:py-6" dir="rtl">
         <AdminPageHeader
            title={t('title')}
            description={t('subtitle')}
            actions={
               <Button asChild>
                  <Link href="/admin/shipping/new">
                     <PlusIcon className="me-2 h-4 w-4" aria-hidden="true" />
                     {t('addMethod')}
                  </Link>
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
               <div className="bg-card overflow-x-auto rounded-lg border border-border">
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
                              {method.type === 'CarrierCalculated' ? (
                                 <button
                                    type="button"
                                    disabled
                                    className="rounded-lg border px-3 py-2 text-xs opacity-40"
                                 >
                                    {t('edit')}
                                 </button>
                              ) : (
                                 <Link
                                    href={`/admin/shipping/${method.id}`}
                                    className="rounded-lg border px-3 py-2 text-xs"
                                 >
                                    {t('edit')}
                                 </Link>
                              )}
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
                                    setPendingDisable(method)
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

         <ConfirmDialog
            open={pendingDisable !== null}
            onOpenChange={(open) => {
               /* v8 ignore next -- radix only emits close events for a controlled dialog */
               if (!open) setPendingDisable(null)
            }}
            title={t('deleteStop')}
            description={
               pendingDisable
                  ? `${pendingDisable.title} — ${t('confirmDisable')}`
                  : t('confirmDisable')
            }
            confirmLabel={t('deleteStop')}
            onConfirm={() => {
               void confirmDisable()
            }}
         />
      </main>
   )
}
