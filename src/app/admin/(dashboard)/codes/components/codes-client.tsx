'use client'

import { formatISO } from 'date-fns'
import { format } from 'date-fns-jalali'
import { useTranslations } from 'next-intl'
import { type SyntheticEvent, useEffect, useState } from 'react'

interface DiscountCode {
   id: string
   code: string
   description: string | null
   percent: number
   stock: number
   maxDiscountAmount: number
   minOrderAmount: number
   maxUsesPerUser: number
   startDate: string
   endDate: string
   createdAt: string
   _count?: { order: number }
}

export function DiscountCodesClient() {
   const t = useTranslations('adminCodes')
   const [codes, setCodes] = useState<DiscountCode[]>([])
   const [loading, setLoading] = useState(true)
   const [saving, setSaving] = useState(false)
   const [message, setMessage] = useState('')
   const [form, setForm] = useState(() => ({
      code: '',
      description: '',
      percent: '10',
      stock: '10',
      maxDiscountAmount: '500000',
      minOrderAmount: '0',
      maxUsesPerUser: '1',
      startDate: formatISO(new Date(), { representation: 'date' }),
      endDate: '',
   }))

   async function loadCodes() {
      try {
         const response = await fetch('/api/admin/codes', { cache: 'no-store' })
         if (!response.ok) throw new Error(t('errFetchFailed'))
         setCodes((await response.json()) as DiscountCode[])
      } catch (error) {
         setMessage(
            error instanceof Error ? error.message : t('errFetchFallback')
         )
      } finally {
         setLoading(false)
      }
   }

   useEffect(() => {
      async function init() {
         try {
            const response = await fetch('/api/admin/codes', {
               cache: 'no-store',
            })
            if (!response.ok) throw new Error(t('errFetchFailed'))
            setCodes((await response.json()) as DiscountCode[])
         } catch (error) {
            setMessage(
               error instanceof Error ? error.message : t('errFetchFallback')
            )
         } finally {
            setLoading(false)
         }
      }
      void init()
   }, [t])

   async function createCode(event: SyntheticEvent<HTMLFormElement>) {
      event.preventDefault()
      setSaving(true)
      setMessage('')
      try {
         const response = await fetch('/api/admin/codes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               ...form,
               percent: Number(form.percent),
               stock: Number(form.stock),
               maxDiscountAmount: Number(form.maxDiscountAmount),
               minOrderAmount: Number(form.minOrderAmount),
               maxUsesPerUser: Number(form.maxUsesPerUser),
               startDate: new Date(
                  form.startDate + 'T00:00:00.000Z'
               ).toISOString(),
               endDate: new Date(form.endDate + 'T23:59:59.999Z').toISOString(),
            }),
         })
         const result = (await response.json()) as { message?: string }
         if (!response.ok) {
            const errorMessages: Record<string, string> = {
               DISCOUNT_CODE_ALREADY_EXISTS: t('errDuplicate'),
               INVALID_DISCOUNT_CODE: t('errInvalid'),
            }
            throw new Error(
               errorMessages[result.message ?? ''] ?? t('errCreateFailed')
            )
         }
         setForm({ ...form, code: '', description: '' })
         setMessage(t('createdSuccess'))
         await loadCodes()
      } catch (error) {
         setMessage(
            error instanceof Error ? error.message : t('errCreateFallback')
         )
      } finally {
         setSaving(false)
      }
   }

   async function updateCode(code: DiscountCode) {
      setSaving(true)
      setMessage('')
      try {
         const response = await fetch('/api/admin/codes/' + code.id, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               percent: code.percent,
               stock: code.stock,
               description: code.description,
               minOrderAmount: code.minOrderAmount,
               maxUsesPerUser: code.maxUsesPerUser,
            }),
         })
         if (!response.ok) throw new Error(t('errSaveFailed'))
         setMessage(t('savedSuccess'))
         await loadCodes()
      } catch (error) {
         setMessage(
            error instanceof Error ? error.message : t('errSaveFallback')
         )
      } finally {
         setSaving(false)
      }
   }

   async function deleteCode(code: DiscountCode) {
      if (!globalThis.confirm(t('confirmDelete', { code: code.code }))) return
      setSaving(true)
      setMessage('')
      try {
         const response = await fetch('/api/admin/codes/' + code.id, {
            method: 'DELETE',
         })
         const result = (await response.json()) as { message?: string }
         if (!response.ok) {
            if (result.message === 'DISCOUNT_CODE_IN_USE') {
               throw new Error(t('errInUse'))
            }
            throw new Error(t('errDeleteFailed'))
         }
         setMessage(t('deletedSuccess'))
         await loadCodes()
      } catch (error) {
         setMessage(
            error instanceof Error ? error.message : t('errDeleteFallback')
         )
      } finally {
         setSaving(false)
      }
   }

   function patchLocal(id: string, patch: Partial<DiscountCode>) {
      setCodes((items) =>
         items.map((item) => (item.id === id ? { ...item, ...patch } : item))
      )
   }

   return (
      <div dir="rtl" className="space-y-8">
         <form
            onSubmit={(event) => {
               void createCode(event)
            }}
            className="grid gap-4 rounded-xl border p-4 md:grid-cols-3"
         >
            <label className="space-y-1 text-sm">
               {t('codeLabel')}
               <input
                  required
                  minLength={3}
                  maxLength={40}
                  value={form.code}
                  onChange={(event) => {
                     setForm({
                        ...form,
                        code: event.target.value.toUpperCase(),
                     })
                  }}
                  className="w-full rounded-md border bg-background p-2"
                  placeholder={t('codePlaceholder')}
               />
            </label>
            <label className="space-y-1 text-sm">
               {t('percentLabel')}
               <input
                  required
                  type="number"
                  min="1"
                  max="100"
                  value={form.percent}
                  onChange={(event) => {
                     setForm({ ...form, percent: event.target.value })
                  }}
                  className="w-full rounded-md border bg-background p-2"
               />
            </label>
            <label className="space-y-1 text-sm">
               {t('stockLabel')}
               <input
                  required
                  type="number"
                  min="0"
                  value={form.stock}
                  onChange={(event) => {
                     setForm({ ...form, stock: event.target.value })
                  }}
                  className="w-full rounded-md border bg-background p-2"
               />
            </label>
            <label className="space-y-1 text-sm">
               {t('maxAmountLabel')}
               <input
                  required
                  type="number"
                  min="1"
                  value={form.maxDiscountAmount}
                  onChange={(event) => {
                     setForm({ ...form, maxDiscountAmount: event.target.value })
                  }}
                  className="w-full rounded-md border bg-background p-2"
               />
            </label>
            <label className="space-y-1 text-sm">
               {t('minOrderAmountLabel')}
               <input
                  required
                  type="number"
                  min="0"
                  value={form.minOrderAmount}
                  onChange={(event) => {
                     setForm({ ...form, minOrderAmount: event.target.value })
                  }}
                  className="w-full rounded-md border bg-background p-2"
               />
            </label>
            <label className="space-y-1 text-sm">
               {t('maxUsesPerUserLabel')}
               <input
                  required
                  type="number"
                  min="0"
                  value={form.maxUsesPerUser}
                  onChange={(event) => {
                     setForm({ ...form, maxUsesPerUser: event.target.value })
                  }}
                  className="w-full rounded-md border bg-background p-2"
               />
            </label>
            <label className="space-y-1 text-sm">
               {t('startDateLabel')}
               <input
                  required
                  type="date"
                  value={form.startDate}
                  onChange={(event) => {
                     setForm({ ...form, startDate: event.target.value })
                  }}
                  className="w-full rounded-md border bg-background p-2"
               />
            </label>
            <label className="space-y-1 text-sm">
               {t('endDateLabel')}
               <input
                  required
                  type="date"
                  min={form.startDate}
                  value={form.endDate}
                  onChange={(event) => {
                     setForm({ ...form, endDate: event.target.value })
                  }}
                  className="w-full rounded-md border bg-background p-2"
               />
            </label>
            <label className="space-y-1 text-sm md:col-span-2">
               {t('descriptionLabel')}
               <input
                  value={form.description}
                  onChange={(event) => {
                     setForm({ ...form, description: event.target.value })
                  }}
                  className="w-full rounded-md border bg-background p-2"
                  placeholder={t('descriptionPlaceholder')}
               />
            </label>
            <div className="flex items-end">
               <button
                  disabled={saving}
                  className="rounded-md bg-primary px-5 py-2 text-primary-foreground disabled:opacity-50"
                  type="submit"
               >
                  {t('submitCreate')}
               </button>
            </div>
         </form>

         {message ? (
            <p role="status" className="text-sm text-muted-foreground">
               {message}
            </p>
         ) : null}

         <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-190 text-right text-sm">
               <thead className="bg-muted/50">
                  <tr>
                     <th className="p-3">{t('colCode')}</th>
                     <th className="p-3">{t('colPercent')}</th>
                     <th className="p-3">{t('colStock')}</th>
                     <th className="p-3">{t('colLimits')}</th>
                     <th className="p-3">{t('colOrders')}</th>
                     <th className="p-3">{t('colValidity')}</th>
                     <th className="p-3">{t('colActions')}</th>
                  </tr>
               </thead>
               <tbody>
                  {loading ? (
                     <tr>
                        <td className="p-4" colSpan={7}>
                           {t('loading')}
                        </td>
                     </tr>
                  ) : null}
                  {!loading && codes.length === 0 ? (
                     <tr>
                        <td className="p-4 text-muted-foreground" colSpan={7}>
                           {t('empty')}
                        </td>
                     </tr>
                  ) : null}
                  {codes.map((code) => (
                     <tr key={code.id} className="border-t">
                        <td className="p-3">
                           <strong dir="ltr">{code.code}</strong>
                           <div className="text-xs text-muted-foreground">
                              {code.description}
                           </div>
                        </td>
                        <td className="p-3">
                           <input
                              aria-label={t('percentAria', { code: code.code })}
                              type="number"
                              min="1"
                              max="100"
                              value={code.percent}
                              onChange={(event) => {
                                 patchLocal(code.id, {
                                    percent: Number(event.target.value),
                                 })
                              }}
                              className="w-20 rounded border bg-background p-1"
                           />
                        </td>
                        <td className="p-3">
                           <input
                              aria-label={t('stockAria', { code: code.code })}
                              type="number"
                              min="0"
                              value={code.stock}
                              onChange={(event) => {
                                 patchLocal(code.id, {
                                    stock: Number(event.target.value),
                                 })
                              }}
                              className="w-24 rounded border bg-background p-1"
                           />
                        </td>
                        <td className="space-y-1 p-3 text-xs">
                           <div>
                              {t('minOrderShort', {
                                 amount: String(code.minOrderAmount),
                              })}
                           </div>
                           <div>
                              {t('maxUsesShort', {
                                 count: String(code.maxUsesPerUser),
                              })}
                           </div>
                        </td>
                        <td className="p-3">{code._count?.order ?? 0}</td>
                        <td className="p-3">
                           {t('dateRange', {
                              start: format(new Date(code.startDate), 'PP'),
                              end: format(new Date(code.endDate), 'PP'),
                           })}
                        </td>
                        <td className="space-x-2 space-x-reverse p-3">
                           <button
                              disabled={saving}
                              onClick={() => {
                                 void updateCode(code)
                              }}
                              className="text-primary disabled:opacity-50"
                           >
                              {t('save')}
                           </button>
                           <button
                              disabled={saving || (code._count?.order ?? 0) > 0}
                              onClick={() => {
                                 void deleteCode(code)
                              }}
                              className="text-destructive disabled:opacity-40"
                           >
                              {t('delete')}
                           </button>
                        </td>
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>
      </div>
   )
}
