'use client'

import messages from '@/message/fa.json'
import { createTranslator, useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'

interface Settings {
   taxEnabled: boolean
   taxRate: number
   taxLabel: string
   currency: 'IRT'
   gateway: {
      isActive: boolean
      sandbox: boolean
      credentialsConfigured: boolean
   }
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
   GATEWAY_HAS_PENDING_TRANSACTIONS: settingsStaticT('errPendingTransactions'),
   GATEWAY_CREDENTIALS_REQUIRED_OR_ENCRYPTION_KEY_INVALID: settingsStaticT(
      'errCredentialsRequired'
   ),
   APP_SETTINGS_ENCRYPTION_KEY_REQUIRED: settingsStaticT(
      'errEncryptionKeyRequired'
   ),
}

function messageFor(code: string, fallback: string) {
   return MESSAGES[code] ?? fallback
}

const inputClass =
   'w-full rounded-lg border bg-background px-3 py-2.5 text-sm outline-none transition focus:border-primary'

export default function SettingsPage() {
   const t = useTranslations('adminSettings')
   const commonT = useTranslations('common')
   const [settings, setSettings] = useState<Settings | null>(null)
   const [merchantKey, setMerchantKey] = useState('')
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
      return (
         <div className="mx-auto max-w-3xl pb-12 pt-2" dir="rtl">
            <h1 className="text-2xl font-bold">{t('title')}</h1>
            <p role="alert" className="mt-4 rounded-lg border p-4 text-sm">
               {message || t('unavailable')}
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

   async function saveSettings(event: { preventDefault: () => void }) {
      event.preventDefault()
      /* The form that calls this is only rendered once `settings` is loaded, so
         this cannot fire; it exists because TS cannot carry the `if (!settings)`
         narrowing below into a closure. */
      /* v8 ignore next 2 -- unreachable: the submit button is behind that guard */
      if (!settings) return
      const current = settings
      setSaving(true)
      setMessage('')
      setError(false)

      try {
         const response = await fetch('/api/admin/settings', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
               taxEnabled: current.taxEnabled,
               taxRate: current.taxRate / 100,
               taxLabel: current.taxLabel,
               currency: 'IRT',
               gatewayActive: current.gateway.isActive,
               sandbox: current.gateway.sandbox,
               ...(merchantKey.trim()
                  ? { merchantKey: merchantKey.trim() }
                  : {}),
            }),
         })
         const result = await response.json()
         if (!response.ok)
            throw new Error(result.message || 'SETTINGS_SAVE_FAILED')
         setMerchantKey('')
         setMessage(t('savedSuccess'))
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

         {settings.gateway.isActive &&
            !settings.gateway.credentialsConfigured && (
               <p
                  role="alert"
                  className="rounded-lg border border-chart-3/60 p-3 text-sm"
               >
                  {t('unreadableKeyAlert')}
               </p>
            )}

         <form
            onSubmit={(event) => {
               void saveSettings(event)
            }}
            className="space-y-6"
         >
            <section className="space-y-5 rounded-xl border p-5">
               <div>
                  <h2 className="text-lg font-semibold">
                     {t('taxSectionTitle')}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                     {t('taxSectionDesc')}
                  </p>
               </div>

               <label className="flex items-center gap-3 text-sm">
                  <input
                     type="checkbox"
                     checked={settings.taxEnabled}
                     onChange={(event) => {
                        setSettings({
                           ...settings,
                           taxEnabled: event.target.checked,
                        })
                     }}
                     className="size-4 accent-primary"
                  />
                  {t('taxEnabledLabel')}
               </label>

               <div className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-2 text-sm">
                     <span>{t('taxRateLabel')}</span>
                     <input
                        className={inputClass}
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={settings.taxRate}
                        onChange={(event) => {
                           setSettings({
                              ...settings,
                              taxRate: Number(event.target.value),
                           })
                        }}
                        required
                     />
                  </label>
                  <label className="space-y-2 text-sm">
                     <span>{t('taxTitleLabel')}</span>
                     <input
                        className={inputClass}
                        maxLength={80}
                        value={settings.taxLabel}
                        onChange={(event) => {
                           setSettings({
                              ...settings,
                              taxLabel: event.target.value,
                           })
                        }}
                        required
                     />
                  </label>
               </div>
               <p className="text-xs text-muted-foreground">
                  {t('currencyNotice')}
               </p>
            </section>

            <section className="space-y-5 rounded-xl border p-5">
               <div>
                  <h2 className="text-lg font-semibold">
                     {t('gatewaySectionTitle')}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                     {t('gatewaySectionDesc')}
                  </p>
               </div>

               <label className="flex items-center gap-3 text-sm">
                  <input
                     type="checkbox"
                     checked={settings.gateway.sandbox}
                     onChange={(event) => {
                        setSettings({
                           ...settings,
                           gateway: {
                              ...settings.gateway,
                              sandbox: event.target.checked,
                           },
                        })
                     }}
                     className="size-4 accent-primary"
                  />
                  {t('sandboxLabel')}
               </label>

               <label className="block space-y-2 text-sm">
                  <span>{t('merchantKeyLabel')}</span>
                  <input
                     className={inputClass}
                     type="password"
                     autoComplete="new-password"
                     value={merchantKey}
                     onChange={(event) => {
                        setMerchantKey(event.target.value)
                     }}
                     placeholder={
                        settings.gateway.credentialsConfigured
                           ? t('merchantKeyKeepPlaceholder')
                           : t('merchantKeyEnterPlaceholder')
                     }
                  />
                  <span className="block text-xs text-muted-foreground">
                     {settings.gateway.credentialsConfigured
                        ? t('keyConfiguredHint')
                        : t('keyNotConfiguredHint')}
                  </span>
               </label>

               <label className="flex items-center gap-3 text-sm">
                  <input
                     type="checkbox"
                     checked={settings.gateway.isActive}
                     onChange={(event) => {
                        setSettings({
                           ...settings,
                           gateway: {
                              ...settings.gateway,
                              isActive: event.target.checked,
                           },
                        })
                     }}
                     className="size-4 accent-primary"
                  />
                  {t('gatewayActiveLabel')}
               </label>

               <p className="rounded-lg bg-muted/50 p-3 text-xs leading-6 text-muted-foreground">
                  {t('gatewaySetupNote')}
               </p>
            </section>

            <div className="flex flex-wrap items-center justify-between gap-3">
               <p className="text-xs text-muted-foreground">
                  {t('pendingTransactionsNote')}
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
