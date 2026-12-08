'use client'

import { AlertModal } from '@/components/admin/modals/alert-modal'
import { Button } from '@/components/admin/ui/button'
import { useSyncedState } from '@/hooks/use-synced-state'
import type { CodeStatus } from '@/lib/admin/codes'
import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import {
   CheckIcon,
   CircleSlashIcon,
   ClockIcon,
   SaveIcon,
   SearchXIcon,
   TagIcon,
   Trash2Icon,
   XIcon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'react-hot-toast'

export interface CodeColumn {
   id: string
   code: string
   description: string | null
   percent: number
   stock: number
   minOrderAmount: number
   maxUsesPerUser: number
   /** Preformatted Jalali «{start} تا {end}» — every viewer reads it alike. */
   validity: string
   orders: number
   status: CodeStatus
}

const codesT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminCodes',
})

const nf = new Intl.NumberFormat('fa-IR')

interface CodesTableProps {
   data: CodeColumn[]
   /**
    * Distinguishes «store has no codes yet» from «filters matched nothing»
    * so the empty state can offer the right recovery.
    */
   hasActiveFilters?: boolean
}

const statusLabelKeys: Record<
   CodeStatus,
   'statusActive' | 'statusUpcoming' | 'statusExpired' | 'statusExhausted'
> = {
   active: 'statusActive',
   upcoming: 'statusUpcoming',
   expired: 'statusExpired',
   exhausted: 'statusExhausted',
}

const statusStyles: Record<
   CodeStatus,
   { className: string; Icon: typeof CheckIcon }
> = {
   active: { className: 'bg-success/10 text-success', Icon: CheckIcon },
   upcoming: {
      className: 'bg-warning-soft text-warning-foreground',
      Icon: ClockIcon,
   },
   expired: { className: 'bg-muted text-muted-foreground', Icon: XIcon },
   exhausted: {
      className: 'bg-destructive/10 text-destructive',
      Icon: CircleSlashIcon,
   },
}

function StatusPill({ status }: Readonly<{ status: CodeStatus }>) {
   const { className, Icon } = statusStyles[status]
   const label = codesT(statusLabelKeys[status])

   return (
      <span
         className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-2xs font-semibold',
            className
         )}
      >
         <Icon className="h-3.5 w-3.5" aria-hidden="true" />
         <span className="text-2xs">{label}</span>
      </span>
   )
}

function EmptyState({
   hasActiveFilters,
}: Readonly<{ hasActiveFilters: boolean }>) {
   if (!hasActiveFilters) {
      return (
         <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
               <TagIcon className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="text-base font-semibold tracking-normal">
               {codesT('codesFreshTitle')}
            </p>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">
               {codesT('codesFreshDescription')}
            </p>
         </div>
      )
   }

   return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
         <span className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
            <SearchXIcon className="h-7 w-7" aria-hidden="true" />
         </span>
         <p className="text-base font-semibold tracking-normal">
            {codesT('codesEmptyTitle')}
         </p>
         <p className="max-w-md text-sm leading-6 text-muted-foreground">
            {codesT('codesEmptyDescription')}
         </p>
         <Button size="sm" variant="outline" asChild>
            <Link href="/admin/codes" className="mt-1">
               <XIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
               {codesT('codesEmptyClear')}
            </Link>
         </Button>
      </div>
   )
}

interface RowProps {
   item: CodeColumn
   saving: boolean
   onPatch: (id: string, patch: Partial<CodeColumn>) => void
   onSave: (item: CodeColumn) => void
   onDelete: (item: CodeColumn) => void
}

function LimitsCell({ item }: Readonly<{ item: CodeColumn }>) {
   return (
      <div className="space-y-0.5 text-2xs leading-5 text-muted-foreground">
         <div>
            {codesT('minOrderShort', {
               amount: nf.format(item.minOrderAmount),
            })}
         </div>
         <div>
            {codesT('maxUsesShort', { count: String(item.maxUsesPerUser) })}
         </div>
      </div>
   )
}

function CodeIdentity({ item }: Readonly<{ item: CodeColumn }>) {
   return (
      <>
         <strong dir="ltr" className="font-semibold tracking-normal">
            {item.code}
         </strong>
         {item.description ? (
            <span className="block truncate text-2xs font-normal text-muted-foreground">
               {item.description}
            </span>
         ) : null}
      </>
   )
}

function PercentInput({
   item,
   saving,
   onPatch,
}: Readonly<Pick<RowProps, 'item' | 'saving' | 'onPatch'>>) {
   return (
      <input
         aria-label={codesT('percentAria', { code: item.code })}
         type="number"
         min={1}
         max={100}
         value={item.percent}
         disabled={saving}
         onChange={(event) => {
            onPatch(item.id, { percent: Number(event.target.value) })
         }}
         className="h-9 w-16 rounded-md border border-border bg-background px-2 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
   )
}

function StockInput({
   item,
   saving,
   onPatch,
}: Readonly<Pick<RowProps, 'item' | 'saving' | 'onPatch'>>) {
   return (
      <input
         aria-label={codesT('stockAria', { code: item.code })}
         type="number"
         min={0}
         value={item.stock}
         disabled={saving}
         onChange={(event) => {
            onPatch(item.id, { stock: Number(event.target.value) })
         }}
         className="h-9 w-20 rounded-md border border-border bg-background px-2 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
   )
}

function RowActions({
   item,
   saving,
   onSave,
   onDelete,
}: Readonly<Omit<RowProps, 'onPatch'>>) {
   const inUse = item.orders > 0

   return (
      <div className="flex items-center gap-1">
         <Button
            type="button"
            variant="ghost"
            size="icon"
            title={codesT('save')}
            aria-label={codesT('save')}
            disabled={saving}
            onClick={() => {
               onSave(item)
            }}
         >
            <SaveIcon className="h-4 w-4" aria-hidden="true" />
         </Button>
         <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-destructive hover:text-destructive"
            title={inUse ? codesT('errInUse') : codesT('delete')}
            aria-label={codesT('delete')}
            disabled={saving || inUse}
            onClick={() => {
               onDelete(item)
            }}
         >
            <Trash2Icon className="h-4 w-4" aria-hidden="true" />
         </Button>
      </div>
   )
}

export function CodesTable({
   data,
   hasActiveFilters = false,
}: Readonly<CodesTableProps>) {
   const router = useRouter()
   /* Re-syncs after router.refresh() sends fresh server data — adjusting
      state during render is the sanctioned alternative to an effect. */
   const [rows, setRows] = useSyncedState(data)
   const [saving, setSaving] = useState(false)
   const [deleteTarget, setDeleteTarget] = useState<CodeColumn | null>(null)

   const patchLocal = (id: string, patch: Partial<CodeColumn>) => {
      setRows((items) =>
         items.map((item) => (item.id === id ? { ...item, ...patch } : item))
      )
   }

   const save = async (item: CodeColumn) => {
      setSaving(true)
      try {
         const response = await fetch(`/api/admin/codes/${item.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               percent: item.percent,
               stock: item.stock,
               description: item.description,
               minOrderAmount: item.minOrderAmount,
               maxUsesPerUser: item.maxUsesPerUser,
            }),
         })
         if (!response.ok) {
            toast.error(codesT('errSaveFailed'))
            return
         }
         toast.success(codesT('savedSuccess'))
         router.refresh()
      } catch {
         toast.error(codesT('errSaveFallback'))
      } finally {
         setSaving(false)
      }
   }

   const confirmDelete = async (target: CodeColumn) => {
      setSaving(true)
      try {
         const response = await fetch(`/api/admin/codes/${target.id}`, {
            method: 'DELETE',
         })
         if (!response.ok) {
            const result = (await response.json().catch(() => null)) as {
               message?: string
            } | null

            toast.error(
               result?.message === 'DISCOUNT_CODE_IN_USE'
                  ? codesT('errInUse')
                  : codesT('errDeleteFailed')
            )
            return
         }
         toast.success(codesT('deletedSuccess'))
         router.refresh()
      } catch {
         toast.error(codesT('errDeleteFallback'))
      } finally {
         setSaving(false)
         setDeleteTarget(null)
      }
   }

   if (rows.length === 0) {
      return <EmptyState hasActiveFilters={hasActiveFilters} />
   }

   const shared = { saving }

   return (
      <>
         {/* Desktop / tablet table */}
         <div className="bg-card hidden overflow-x-auto rounded-lg border border-border md:block">
            <table className="w-full min-w-200 text-sm">
               <thead className="bg-secondary/50">
                  <tr>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {codesT('colCode')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {codesT('colPercent')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {codesT('colStock')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {codesT('colLimits')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {codesT('colOrders')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {codesT('colValidity')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {codesT('colStatus')}
                     </th>
                     <th
                        scope="col"
                        className="px-3 py-2.5 text-start text-2xs font-semibold text-muted-foreground"
                     >
                        {codesT('colActions')}
                     </th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-border">
                  {rows.map((item) => (
                     <tr
                        key={item.id}
                        className="align-middle transition-colors hover:bg-muted/40"
                     >
                        <td className="max-w-48 px-3 py-2">
                           <CodeIdentity item={item} />
                        </td>
                        <td className="px-3 py-2">
                           <PercentInput
                              item={item}
                              onPatch={patchLocal}
                              {...shared}
                           />
                        </td>
                        <td className="px-3 py-2">
                           <StockInput
                              item={item}
                              onPatch={patchLocal}
                              {...shared}
                           />
                        </td>
                        <td className="px-3 py-2">
                           <LimitsCell item={item} />
                        </td>
                        <td className="px-3 py-2 tabular-nums text-muted-foreground">
                           {nf.format(item.orders)}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-2xs tabular-nums text-muted-foreground">
                           {item.validity}
                        </td>
                        <td className="px-3 py-2">
                           <StatusPill status={item.status} />
                        </td>
                        <td className="px-3 py-2">
                           <RowActions
                              item={item}
                              onSave={(target) => {
                                 void save(target)
                              }}
                              onDelete={setDeleteTarget}
                              {...shared}
                           />
                        </td>
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>

         {/* Mobile cards */}
         <ul className="grid gap-2 md:hidden">
            {rows.map((item) => (
               <li
                  key={item.id}
                  className="rounded-lg border border-border bg-card p-3"
               >
                  <div className="flex items-start justify-between gap-2">
                     <CodeIdentity item={item} />
                     <StatusPill status={item.status} />
                  </div>
                  <p className="mt-1 text-2xs tabular-nums text-muted-foreground">
                     {item.validity}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                     <div className="flex items-center gap-2">
                        <PercentInput
                           item={item}
                           onPatch={patchLocal}
                           {...shared}
                        />
                        <StockInput
                           item={item}
                           onPatch={patchLocal}
                           {...shared}
                        />
                     </div>
                     <RowActions
                        item={item}
                        onSave={(target) => {
                           void save(target)
                        }}
                        onDelete={setDeleteTarget}
                        {...shared}
                     />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-2xs text-muted-foreground">
                     <LimitsCell item={item} />
                     <span className="tabular-nums">
                        {codesT('colOrders')}: {nf.format(item.orders)}
                     </span>
                  </div>
               </li>
            ))}
         </ul>

         {deleteTarget ? (
            <AlertModal
               isOpen
               onClose={() => {
                  setDeleteTarget(null)
               }}
               onConfirm={() => {
                  void confirmDelete(deleteTarget)
               }}
               loading={saving}
            />
         ) : null}
      </>
   )
}
