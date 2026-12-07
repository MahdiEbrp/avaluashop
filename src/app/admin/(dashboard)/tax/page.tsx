'use client'

import { ConfirmDialog } from '@/components/admin/confirm-dialog'
import { FiltersCard } from '@/components/admin/filters-card'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import { useSyncedState } from '@/hooks/use-synced-state'
import messages from '@/message/fa.json'
import {
   CheckCircle2Icon,
   ReceiptIcon,
   PercentIcon,
   PlusIcon,
   XCircleIcon,
} from 'lucide-react'
import { createTranslator, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useState } from 'react'

interface TaxRate {
   id: string
   title: string
   rate: number
   appliesToShipping: boolean
   isActive: boolean
   priority: number
   createdAt: string
}

const taxStaticT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminTax',
})

const MESSAGES: Record<string, string> = {
   TAX_RATES_READ_FAILED: taxStaticT('errReadFailed'),
   TAX_RATE_SAVE_FAILED: taxStaticT('errSaveFailed'),
   INVALID_TAX_RATE: taxStaticT('errInvalid'),
   TAX_RATE_NOT_FOUND: taxStaticT('errNotFound'),
   TAX_RATE_DELETE_FAILED: taxStaticT('errDisableFailed'),
}

const messageFor = (code: string, fallback: string) =>
   MESSAGES[code] ?? fallback

const inputClass =
   'w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-primary'

const nf = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 })

/** `rate` is stored as a fraction; the operator reads a percentage. */
const rateLabel = (rate: number) => taxStaticT('percent', { value: nf.format(rate * 100) })

export default function TaxPage() {
   return (
      <Suspense>
         <TaxContent />
      </Suspense>
   )
}

function TaxContent() {
   const t = useTranslations('adminTax')
   const commonT = useTranslations('common')
   const router = useRouter()
   const params = useSearchParams()
   const urlQuery = params.get('q') ?? ''
   const [query, setQuery] = useSyncedState(urlQuery)
   const status = params.get('status') ?? ''
   const activeCount =
      Number(Boolean(urlQuery)) + Number(status === 'active' || status === 'inactive')
   const [rates, setRates] = useState<TaxRate[]>([])
   const [loading, setLoading] = useState(true)
   const [message, setMessage] = useState('')
   const [error, setError] = useState(false)

   const filtered = rates.filter((rate) => {
      const matchesQuery = rate.title
         .toLocaleLowerCase()
         .includes(urlQuery.trim().toLocaleLowerCase())
      const matchesStatus =
         (status !== 'active' && status !== 'inactive') ||
         rate.isActive === (status === 'active')
      return matchesQuery && matchesStatus
   })
   const rawPage = Number(params.get('page'))
   const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
   const totalPages = Math.max(1, Math.ceil(filtered.length / 12))
   const visible = filtered.slice((page - 1) * 12, page * 12)
   const activeRates = rates.filter((rate) => rate.isActive).length
   const shippingRates = rates.filter(
      (rate) => rate.isActive && rate.appliesToShipping
   ).length

   function updateUrl(changes: Record<string, string>) {
      const next = new URLSearchParams(params.toString())
      for (const [key, value] of Object.entries(changes)) {
         if (value) next.set(key, value)
         else next.delete(key)
      }
      const search = next.toString()
      router.push(search ? `/admin/tax?${search}` : '/admin/tax')
   }

   const load = useCallback(async () => {
      setLoading(true)
      try {
         const response = await fetch('/api/admin/tax-rates', {
            cache: 'no-store',
         })
         const data = await response.json()
         if (!response.ok) throw new Error(data.message || 'TAX_RATES_READ_FAILED')
         setRates(data)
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

   async function toggle(rate: TaxRate) {
      try {
         const response = await fetch(`/api/admin/tax-rates/${rate.id}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ isActive: !rate.isActive }),
         })
         if (!response.ok) throw new Error('TAX_RATE_SAVE_FAILED')
         await load()
      } catch {
         setMessage(t('errToggleFailed'))
         setError(true)
      }
   }

   const [pendingDisable, setPendingDisable] = useState<TaxRate | null>(null)

   async function confirmDisable() {
      const rate = pendingDisable
      /* v8 ignore next -- the confirm button only exists while a rate is pending; the guard is defensive */
      if (!rate) return
      try {
         const response = await fetch(`/api/admin/tax-rates/${rate.id}`, {
            method: 'DELETE',
         })
         if (!response.ok) throw new Error('TAX_RATE_DELETE_FAILED')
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
                  <Link href="/admin/tax/new">
                     <PlusIcon className="me-2 h-4 w-4" aria-hidden="true" />
                     {t('addRate')}
                  </Link>
               </Button>
            }
         />
         <AdminStats
            items={[
               {
                  id: 'total',
                  label: t('statsTotal'),
                  value: nf.format(rates.length),
                  icon: ReceiptIcon,
               },
               {
                  id: 'active',
                  label: t('statsActive'),
                  value: nf.format(activeRates),
                  tone: 'success',
                  icon: CheckCircle2Icon,
               },
               {
                  id: 'inactive',
                  label: t('statsInactive'),
                  value: nf.format(rates.length - activeRates),
                  icon: XCircleIcon,
               },
               {
                  id: 'shipping',
                  label: t('statsShipping'),
                  value: nf.format(shippingRates),
                  icon: PercentIcon,
               },
            ]}
         />

         <p
            role="note"
            className="rounded-lg border border-chart-5/60 bg-secondary/40 p-3 text-sm leading-7 text-secondary-foreground dark:border-chart-5/40 dark:bg-brand-ink/30 dark:text-secondary"
         >
            {t('multiRateNotice')}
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
               <label className="space-y-1 text-sm sm:col-span-3">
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
                        /* Through `updateUrl` so this path shares the one
                           place that writes the query string. */
                        updateUrl({ q: '', status: '', page: '' })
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
                     <span>{t('columnRate')}</span>
                     <span>{t('columnPercent')}</span>
                     <span>{t('columnShipping')}</span>
                     <span>{t('columnPriority')}</span>
                     <span>{t('columnActions')}</span>
                  </div>
                  <div className="divide-y divide-border">
                     {visible.map((rate) => (
                        <article
                           key={rate.id}
                           className="grid gap-3 p-4 transition-colors hover:bg-muted/30 md:grid-cols-5 md:items-center"
                        >
                           <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                 <h3 className="font-semibold">{rate.title}</h3>
                                 <span className="rounded-full border px-2 py-0.5 text-xs">
                                    {rate.isActive ? t('active') : t('inactive')}
                                 </span>
                              </div>
                           </div>
                           <p className="text-sm font-semibold">
                              {rateLabel(rate.rate)}
                           </p>
                           <p className="text-xs text-muted-foreground">
                              {rate.appliesToShipping
                                 ? t('shippingIncluded')
                                 : t('shippingExcluded')}
                           </p>
                           <p className="hidden text-sm text-muted-foreground md:block">
                              {nf.format(rate.priority)}
                           </p>
                           <div className="flex flex-wrap gap-2">
                              <Link
                                 href={`/admin/tax/${rate.id}`}
                                 className="rounded-lg border px-3 py-2 text-xs"
                              >
                                 {t('edit')}
                              </Link>
                              <button
                                 type="button"
                                 onClick={() => {
                                    void toggle(rate)
                                 }}
                                 className="rounded-lg border px-3 py-2 text-xs"
                              >
                                 {rate.isActive ? t('deactivate') : t('activate')}
                              </button>
                              <button
                                 type="button"
                                 onClick={() => {
                                    setPendingDisable(rate)
                                 }}
                                 disabled={!rate.isActive}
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
