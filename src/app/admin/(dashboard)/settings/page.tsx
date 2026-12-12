'use client'

import { SecretsPanel } from '@/app/admin/(dashboard)/settings/components/secrets-panel'
import messages from '@/message/fa.json'
import { ArrowLeft, CreditCard, Receipt } from 'lucide-react'
import { createTranslator, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

interface Settings {
   currency: 'IRT'
   activeTaxRates: number
   activeGateways: number
   gatewayCount: number
}

const settingsStaticT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminSettings',
})

/* The API speaks stable codes; the operator reads Persian. */
const MESSAGES: Record<string, string> = {
   UNAUTHORIZED: settingsStaticT('errUnauthorized'),
   SETTINGS_READ_FAILED: settingsStaticT('errReadFailed'),
   SETTINGS_SAVE_FAILED: settingsStaticT('errSaveFailed'),
   INVALID_SETTINGS: settingsStaticT('errInvalid'),
}

function messageFor(code: string, fallback: string) {
   return MESSAGES[code] ?? fallback
}

export default function SettingsPage() {
   const t = useTranslations('adminSettings')
   const commonT = useTranslations('common')
   const [settings, setSettings] = useState<Settings | null>(null)
   const [loading, setLoading] = useState(true)
   const [saving, setSaving] = useState(false)
   const [message, setMessage] = useState('')
   const [error, setError] = useState(false)

   const load = useCallback(async () => {
      setLoading(true)
      try {
         const response = await fetch('/api/admin/settings', {
            cache: 'no-store',
         })
         const data = await response.json()
         if (!response.ok)
            throw new Error(data.message || 'SETTINGS_READ_FAILED')
         setSettings(data)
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
      /* Fetch on mount: `load` owns its own loading state, so there is no
         render-cascade to avoid here. */
      // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch; load() manages its own loading flag
      void load()
   }, [load])

   async function save(event: { preventDefault: () => void }) {
      event.preventDefault()
      setSaving(true)
      setMessage('')
      setError(false)

      try {
         const response = await fetch('/api/admin/settings', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ currency: 'IRT' }),
         })
         const result = await response.json()
         if (!response.ok)
            throw new Error(result.message || 'SETTINGS_SAVE_FAILED')
         setMessage(t('savedSuccess'))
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

   if (loading) {
      return (
         <div
            className="py-16 text-center text-sm text-muted-foreground"
            dir="rtl"
         >
            {t('loading')}
         </div>
      )
   }

   if (!settings) {
      /* Every read failure sets `message`, so this screen always has one to
         show; the generic line is the defensive arm for a 200 whose body did
         not parse into settings. */
      /* v8 ignore next 2 */
      const failureLine = message || t('unavailable')

      return (
         <div className="mx-auto max-w-3xl pb-12 pt-2" dir="rtl">
            <h1 className="text-2xl font-bold">{t('title')}</h1>
            <p role="alert" className="mt-4 rounded-lg border p-4 text-sm">
               {failureLine}
            </p>
            <button
               type="button"
               onClick={() => {
                  void load()
               }}
               className="mt-4 rounded-lg border px-4 py-2 text-sm"
            >
               {commonT('retry')}
            </button>
         </div>
      )
   }

   return (
      <div className="mx-auto max-w-3xl space-y-6 pb-12 pt-2" dir="rtl">
         <header>
            <p className="text-sm text-muted-foreground">
               {t('storeManagement')}
            </p>
            <h1 className="mt-1 text-2xl font-bold">{t('title')}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
               {t('subtitle')}
            </p>
         </header>

         {message && (
            <p
               role={error ? 'alert' : 'status'}
               className="rounded-lg border p-3 text-sm"
            >
               {message}
            </p>
         )}

         {/* Both editors used to live on this page as two long forms. They
             are now their own screens, so this page points at them and shows
             the count that makes the link worth clicking. */}
         <nav aria-label={t('relatedSectionsAria')} className="grid gap-4 sm:grid-cols-2">
            <Link
               href="/admin/tax"
               className="group flex items-start gap-3 rounded-xl border bg-card p-5 transition-colors hover:bg-muted/40"
            >
               <span className="bg-secondary text-secondary-foreground grid size-10 shrink-0 place-items-center rounded-lg">
                  <Receipt className="size-5" aria-hidden />
               </span>
               <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                     {t('taxCardTitle')}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                     {t('taxCardCount', { count: settings.activeTaxRates })}
                  </span>
               </span>
               <ArrowLeft
                  className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:-translate-x-1"
                  aria-hidden
               />
            </Link>

            <Link
               href="/admin/gateways"
               className="group flex items-start gap-3 rounded-xl border bg-card p-5 transition-colors hover:bg-muted/40"
            >
               <span className="bg-secondary text-secondary-foreground grid size-10 shrink-0 place-items-center rounded-lg">
                  <CreditCard className="size-5" aria-hidden />
               </span>
               <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                     {t('gatewayCardTitle')}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                     {t('gatewayCardCount', {
                        active: settings.activeGateways,
                        total: settings.gatewayCount,
                     })}
                  </span>
               </span>
               <ArrowLeft
                  className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:-translate-x-1"
                  aria-hidden
               />
            </Link>
         </nav>

         <form
            onSubmit={(event) => {
               void save(event)
            }}
            className="space-y-6"
         >
            <section className="space-y-5 rounded-xl border p-5">
               <div>
                  <h2 className="text-lg font-semibold">
                     {t('currencySectionTitle')}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                     {t('currencySectionDesc')}
                  </p>
               </div>

               <label className="block space-y-2 text-sm">
                  <span>{t('currencyLabel')}</span>
                  <input
                     className="w-full rounded-lg border bg-background px-3 py-2.5 text-sm outline-none transition focus:border-primary"
                     value={t('currencyIrt')}
                     readOnly
                     disabled
                  />
               </label>
               <p className="text-xs text-muted-foreground">
                  {t('currencyNotice')}
               </p>
            </section>

            {/* Below the store form: the currency field is one line, and the
                key manager is a list that grows with every integration. */}
            <SecretsPanel />

            <div className="flex flex-wrap items-center justify-between gap-3">
               <p className="text-xs text-muted-foreground">
                  {t('splitNotice')}
               </p>
               <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
               >
                  {saving ? t('saving') : t('saveSettings')}
               </button>
            </div>
         </form>
      </div>
   )
}
