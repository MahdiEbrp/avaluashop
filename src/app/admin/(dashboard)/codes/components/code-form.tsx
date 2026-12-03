'use client'

import { JalaliRangeCalendar } from '@/components/admin/dashboard/jalali-range-calendar'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import {
   Popover,
   PopoverContent,
   PopoverTrigger,
} from '@/components/ui/popover'
import { parseIsoDate, toFaDigits } from '@/lib/dashboard-range'
import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import { format as formatJalali } from 'date-fns-jalali'
import { faIR } from 'date-fns-jalali/locale'
import {
   CalendarDaysIcon,
   CheckIcon,
   ChevronDownIcon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useRouter } from 'next/navigation'
import { type SyntheticEvent, useState, type ReactNode } from 'react'
import { toast } from 'react-hot-toast'

const codesT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminCodes',
})
const commonT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})

const TEHRAN_START = 'T00:00:00.000+03:30'
const TEHRAN_END = 'T23:59:59.999+03:30'

const dayLabel = (iso?: string): string | null => {
   const date = parseIsoDate(iso)

   return date
      ? toFaDigits(formatJalali(date, 'd MMMM yyyy', { locale: faIR }))
      : null
}

/** «۱۴ آذر ۱۴۰۴ – ۲۸ آذر ۱۴۰۴» for the trigger; placeholder while unset. */
function rangeLabel(from: string, to: string): string | null {
   const fromLabel = dayLabel(from || undefined)
   const toLabel = dayLabel(to || undefined)

   if (fromLabel && toLabel) return `${fromLabel} – ${toLabel}`

   return null
}

/** Label-over-control field — the label is part of the hit target. */
function Field({
   label,
   children,
   className,
}: Readonly<{ label: string; children: ReactNode; className?: string }>) {
   return (
      <label className={cn('block', className)}>
         <span className="mb-1.5 block text-2xs leading-4 font-medium text-muted-foreground">
            {label}
         </span>
         {children}
      </label>
   )
}

const initialForm = {
   code: '',
   description: '',
   percent: '10',
   stock: '10',
   maxDiscountAmount: '500000',
   minOrderAmount: '0',
   maxUsesPerUser: '1',
}

export function CodeForm() {
   const router = useRouter()
   const [saving, setSaving] = useState(false)
   const [form, setForm] = useState(initialForm)
   const [from, setFrom] = useState('')
   const [to, setTo] = useState('')
   const [rangeOpen, setRangeOpen] = useState(false)

   const validityLabel = rangeLabel(from, to)
   const canSubmit = Boolean(from && to) && !saving

   async function createCode(event: SyntheticEvent<HTMLFormElement>) {
      event.preventDefault()
      if (!from || !to) return
      setSaving(true)
      try {
         const response = await fetch('/api/admin/codes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               ...form,
               code: form.code.trim().toUpperCase(),
               description: form.description.trim() || null,
               percent: Number(form.percent),
               stock: Number(form.stock),
               maxDiscountAmount: Number(form.maxDiscountAmount),
               minOrderAmount: Number(form.minOrderAmount),
               maxUsesPerUser: Number(form.maxUsesPerUser),
               startDate: new Date(`${from}${TEHRAN_START}`).toISOString(),
               endDate: new Date(`${to}${TEHRAN_END}`).toISOString(),
            }),
         })
         if (!response.ok) {
            const result = (await response.json().catch(() => null)) as
               | { message?: string }
               | null
            const errorMessages: Record<string, string> = {
               DISCOUNT_CODE_ALREADY_EXISTS: codesT('errDuplicate'),
               INVALID_DISCOUNT_CODE: codesT('errInvalid'),
            }

            toast.error(
               (result?.message && errorMessages[result.message]) ||
                  codesT('errCreateFailed')
            )
            return
         }
         toast.success(codesT('createdSuccess'))
         router.push('/admin/codes')
         router.refresh()
      } catch {
         toast.error(codesT('errCreateFallback'))
      } finally {
         setSaving(false)
      }
   }

   const patch = (key: keyof typeof initialForm) =>
      (event: React.ChangeEvent<HTMLInputElement>) => {
         setForm({ ...form, [key]: event.target.value })
      }

   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            backHref="/admin/codes"
            backLabel={codesT('newBack')}
            title={codesT('newTitle')}
            description={codesT('newDescription')}
         />

         <form
            onSubmit={(event) => {
               void createCode(event)
            }}
            className="grid gap-4 rounded-xl border border-border bg-card p-4 sm:p-5 md:grid-cols-3"
         >
            <Field label={codesT('codeLabel')}>
               <Input
                  required
                  dir="ltr"
                  minLength={3}
                  maxLength={40}
                  value={form.code}
                  onChange={(event) => {
                     setForm({
                        ...form,
                        code: event.target.value.toUpperCase(),
                     })
                  }}
                  placeholder={codesT('codePlaceholder')}
                  autoComplete="off"
                  className="h-10 uppercase"
               />
            </Field>
            <Field label={codesT('percentLabel')}>
               <Input
                  required
                  type="number"
                  min={1}
                  max={100}
                  inputMode="numeric"
                  value={form.percent}
                  onChange={patch('percent')}
                  className="h-10"
               />
            </Field>
            <Field label={codesT('stockLabel')}>
               <Input
                  required
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={form.stock}
                  onChange={patch('stock')}
                  className="h-10"
               />
            </Field>
            <Field label={codesT('maxAmountLabel')}>
               <Input
                  required
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={form.maxDiscountAmount}
                  onChange={patch('maxDiscountAmount')}
                  className="h-10"
               />
            </Field>
            <Field label={codesT('minOrderAmountLabel')}>
               <Input
                  required
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={form.minOrderAmount}
                  onChange={patch('minOrderAmount')}
                  className="h-10"
               />
            </Field>
            <Field label={codesT('maxUsesPerUserLabel')}>
               <Input
                  required
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={form.maxUsesPerUser}
                  onChange={patch('maxUsesPerUser')}
                  className="h-10"
               />
            </Field>

            <Field label={codesT('validityLabel')} className="md:col-span-2">
               <Popover open={rangeOpen} onOpenChange={setRangeOpen}>
                  <PopoverTrigger asChild>
                     <button
                        type="button"
                        aria-label={codesT('validityLabel')}
                        aria-expanded={rangeOpen}
                        className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-sm shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                     >
                        <span
                           className={cn(
                              'flex min-w-0 items-center gap-2 truncate',
                              !validityLabel && 'text-muted-foreground'
                           )}
                        >
                           <CalendarDaysIcon
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                           />
                           <span className="truncate tabular-nums">
                              {validityLabel ?? codesT('validityPlaceholder')}
                           </span>
                        </span>
                        <ChevronDownIcon
                           className={cn(
                              'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
                              rangeOpen && 'rotate-180'
                           )}
                           aria-hidden="true"
                        />
                     </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-auto p-2">
                     <JalaliRangeCalendar
                        fromIso={from || undefined}
                        toIso={to || undefined}
                        allowFutureDays
                        onApply={(fromIso, toIso) => {
                           setFrom(fromIso)
                           setTo(toIso)
                           setRangeOpen(false)
                        }}
                     />
                  </PopoverContent>
               </Popover>
            </Field>

            <Field label={codesT('descriptionLabel')}>
               <Input
                  value={form.description}
                  onChange={patch('description')}
                  placeholder={codesT('descriptionPlaceholder')}
                  maxLength={100}
                  autoComplete="off"
                  className="h-10"
               />
            </Field>

            <div className="flex items-end md:col-span-3">
               <Button type="submit" disabled={!canSubmit}>
                  <CheckIcon className="me-2 h-4 w-4" aria-hidden="true" />
                  {saving ? commonT('saving') : codesT('submitCreate')}
               </Button>
            </div>
         </form>
      </div>
   )
}
