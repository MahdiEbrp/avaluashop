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
   description: string
   websiteUrl: string
   sandbox: boolean
   isActive: boolean
}

interface SubmitEvent {
   preventDefault: () => void
}

const gatewayStaticT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminGateways',
})
const commonStaticT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})

const MESSAGES: Record<string, string> = {
   PAYMENT_PROVIDER_SAVE_FAILED: gatewayStaticT('errSaveFailed'),
   INVALID_PAYMENT_PROVIDER: gatewayStaticT('errInvalid'),
   PAYMENT_PROVIDER_NOT_FOUND: gatewayStaticT('errNotFound'),
   PAYMENT_PROVIDER_TITLE_EXISTS: gatewayStaticT('errTitleExists'),
   GATEWAY_CREDENTIALS_REQUIRED_OR_ENCRYPTION_KEY_INVALID:
      gatewayStaticT('errCredentialsRequired'),
   GATEWAY_HAS_PENDING_TRANSACTIONS: gatewayStaticT('errPendingTransactions'),
}

const messageFor = (code: string, fallback: string) =>
   MESSAGES[code] ?? fallback

function submitLabel(saving: boolean, editingId: string) {
   if (saving) return gatewayStaticT('saving')
   return editingId ? commonStaticT('saveChanges') : gatewayStaticT('addGateway')
}

const emptyDraft: Draft = {
   title: '',
   description: '',
   websiteUrl: '',
   sandbox: true,
   isActive: false,
}

const inputClass =
   'w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-primary'

export interface GatewayFormData {
   id: string
   title: string
   description: string | null
   websiteUrl: string | null
   isActive: boolean
   sandbox: boolean
   credentialsConfigured: boolean
}

export function GatewayForm({
   initialData,
}: Readonly<{ initialData?: GatewayFormData }>) {
   const t = useTranslations('adminGateways')
   const commonT = useTranslations('common')
   const router = useRouter()
   const editingId = initialData?.id ?? ''
   const [draft, setDraft] = useState<Draft>(
      initialData
         ? {
              title: initialData.title,
              description: initialData.description ?? '',
              websiteUrl: initialData.websiteUrl ?? '',
              sandbox: initialData.sandbox,
              isActive: initialData.isActive,
           }
         : emptyDraft
   )
   /* The key is never sent back by the API, so it starts empty on purpose and
     an empty value means "keep the stored one". */
   const [merchantKey, setMerchantKey] = useState('')
   const [saving, setSaving] = useState(false)
   const [message, setMessage] = useState('')

   async function save(event: SubmitEvent) {
      event.preventDefault()
      setSaving(true)
      setMessage('')

      const payload = {
         title: draft.title.trim(),
         description: draft.description.trim() || null,
         websiteUrl: draft.websiteUrl.trim() || null,
         sandbox: draft.sandbox,
         isActive: draft.isActive,
         ...(merchantKey.trim() ? { merchantKey: merchantKey.trim() } : {}),
      }

      try {
         const response = await fetch(
            editingId
               ? `/api/admin/payment-providers/${editingId}`
               : '/api/admin/payment-providers',
            {
               method: editingId ? 'PATCH' : 'POST',
               headers: { 'content-type': 'application/json' },
               body: JSON.stringify(payload),
            }
         )
         const result = await response.json()
         if (!response.ok)
            throw new Error(result.message || 'PAYMENT_PROVIDER_SAVE_FAILED')
         toast.success(t('savedSuccess'))
         router.push('/admin/gateways')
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
            title={editingId ? t('editGateway') : t('addGateway')}
            backHref="/admin/gateways"
            backLabel={t('title')}
         />
         <p
            role="note"
            className="rounded-lg border border-chart-5/60 bg-secondary/40 p-3 text-sm leading-7 text-secondary-foreground dark:border-chart-5/40 dark:bg-brand-ink/30 dark:text-secondary"
         >
            {t('tabapayOnlyNotice')}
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
                  <span>{t('websiteLabel')}</span>
                  <input
                     className={inputClass}
                     type="url"
                     value={draft.websiteUrl}
                     onChange={(event) => {
                        setDraft({ ...draft, websiteUrl: event.target.value })
                     }}
                     placeholder="https://"
                  />
               </label>
               <label className="space-y-1 text-sm sm:col-span-2">
                  <span>{t('descriptionLabel')}</span>
                  <input
                     className={inputClass}
                     maxLength={500}
                     value={draft.description}
                     onChange={(event) => {
                        setDraft({ ...draft, description: event.target.value })
                     }}
                  />
               </label>
               <label className="block space-y-1 text-sm sm:col-span-2">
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
                        initialData?.credentialsConfigured
                           ? t('merchantKeyKeepPlaceholder')
                           : t('merchantKeyEnterPlaceholder')
                     }
                  />
                  <span className="block text-xs text-muted-foreground">
                     {initialData?.credentialsConfigured
                        ? t('keyConfiguredHint')
                        : t('keyNotConfiguredHint')}
                  </span>
               </label>
               <label className="flex items-center gap-3 text-sm">
                  <input
                     type="checkbox"
                     checked={draft.sandbox}
                     onChange={(event) => {
                        setDraft({ ...draft, sandbox: event.target.checked })
                     }}
                     className="size-4 accent-primary"
                  />
                  {t('sandboxLabel')}
               </label>
               <label className="flex items-center gap-3 text-sm">
                  <input
                     type="checkbox"
                     checked={draft.isActive}
                     onChange={(event) => {
                        setDraft({ ...draft, isActive: event.target.checked })
                     }}
                     className="size-4 accent-primary"
                  />
                  {t('activeLabel')}
               </label>
               <p className="rounded-lg bg-muted/50 p-3 text-xs leading-6 text-muted-foreground sm:col-span-2">
                  {t('pendingTransactionsNote')}
               </p>
               <div className="flex gap-2 sm:col-span-2">
                  <button
                     type="submit"
                     disabled={saving}
                     className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                  >
                     {submitLabel(saving, editingId)}
                  </button>
                  <Link
                     href="/admin/gateways"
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
