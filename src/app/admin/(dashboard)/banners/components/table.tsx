'use client'

import { AlertModal } from '@/components/admin/modals/alert-modal'
import { Button } from '@/components/admin/ui/button'
import { cn } from '@/lib/utils'
import type { BannerWithIncludes } from '@/types/prisma'
import { format } from 'date-fns-jalali'
import {
   CheckIcon,
   ChevronDownIcon,
   ChevronUpIcon,
   EditIcon,
   ImageIcon,
   SearchXIcon,
   TrashIcon,
   XIcon,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'react-hot-toast'

interface OrderEntry {
   id: string
   sortOrder: number
}

function StatusCell({ isActive }: Readonly<{ isActive: boolean }>) {
   const t = useTranslations('adminBanners')
   return (
      <span
         className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-2xs font-semibold',
            isActive
               ? 'bg-success/10 text-success'
               : 'bg-muted text-muted-foreground'
         )}
      >
         {isActive ? (
            <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
         ) : (
            <XIcon className="h-3.5 w-3.5" aria-hidden="true" />
         )}
         <span>{isActive ? t('statusActive') : t('statusInactive')}</span>
      </span>
   )
}

export function BannersTable({
   banners,
   order,
   hasActiveFilters,
}: Readonly<{
   banners: BannerWithIncludes[]
   order: OrderEntry[]
   hasActiveFilters: boolean
}>) {
   const t = useTranslations('adminBanners')
   const router = useRouter()
   const [busy, setBusy] = useState(false)
   const [target, setTarget] = useState<string | null>(null)
   const nf = new Intl.NumberFormat('fa-IR')

   async function move(index: number, offset: number) {
      const items = [...order]
      const other = index + offset
      const current = items[index]
      const next = items[other]
      let payload: OrderEntry[] = [
         { id: current.id, sortOrder: next.sortOrder },
         { id: next.id, sortOrder: current.sortOrder },
      ]
      if (current.sortOrder === next.sortOrder) {
         if (items.length > 500) {
            toast.error(t('reorderFailedToast'))
            return
         }
         items[index] = next
         items[other] = current
         payload = items.map((item, position) => ({
            id: item.id,
            sortOrder: position,
         }))
      }
      setBusy(true)
      try {
         const response = await fetch('/api/admin/banners/reorder', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: payload }),
         })
         if (!response.ok) throw new Error('reorder failed')
         router.refresh()
      } catch {
         toast.error(t('reorderFailedToast'))
      } finally {
         setBusy(false)
      }
   }
   async function remove(id: string) {
      setBusy(true)
      try {
         const response = await fetch(`/api/admin/banners/${id}`, {
            method: 'DELETE',
         })
         if (!response.ok) throw new Error('delete failed')
         toast.success(t('deletedToast'))
         router.refresh()
      } catch {
         toast.error(t('deleteFailedToast'))
      } finally {
         setBusy(false)
         setTarget(null)
      }
   }
   if (banners.length === 0)
      return (
         <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
               {hasActiveFilters ? (
                  <SearchXIcon className="h-7 w-7" aria-hidden="true" />
               ) : (
                  <ImageIcon className="h-7 w-7" aria-hidden="true" />
               )}
            </span>
            <p className="text-base font-semibold tracking-normal">
               {hasActiveFilters ? t('noMatches') : t('emptyState')}
            </p>
            {hasActiveFilters ? (
               <Button asChild size="sm" variant="outline" className="mt-1">
                  <Link href="/admin/banners">
                     <XIcon className="me-1.5 h-4 w-4" aria-hidden="true" />
                     {t('filterClear')}
                  </Link>
               </Button>
            ) : null}
         </div>
      )
   return (
      <>
         <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <table className="w-full min-w-160 text-sm">
               <thead className="bg-secondary/50 text-start text-2xs font-semibold text-muted-foreground">
                  <tr>
                     {[
                        t('colLabel'),
                        t('columnStatus'),
                        t('columnCategory'),
                        t('colCreatedAt'),
                        t('colSort'),
                        t('columnActions'),
                     ].map((heading) => (
                        <th
                           key={heading}
                           scope="col"
                           className="px-3 py-2.5 text-start"
                        >
                           {heading}
                        </th>
                     ))}
                  </tr>
               </thead>
               <tbody className="divide-y divide-border">
                  {banners.map((banner) => {
                     const index = order.findIndex(
                        (item) => item.id === banner.id
                     )
                     return (
                        <tr
                           key={banner.id}
                           className="align-middle transition-colors hover:bg-muted/40"
                        >
                           <td className="px-3 py-2">
                              <div className="flex items-center gap-3">
                                 <Image
                                    src={banner.image}
                                    alt=""
                                    width={80}
                                    height={48}
                                    className="h-12 w-20 rounded-md object-cover"
                                 />
                                 <span className="font-semibold">
                                    {banner.label}
                                 </span>
                              </div>
                           </td>
                           <td className="px-3 py-2">
                              <StatusCell isActive={banner.isActive} />
                           </td>
                           <td className="px-3 py-2 text-muted-foreground">
                              {banner.categories
                                 .map((category) => category.title)
                                 .join('، ') || t('noCategory')}
                           </td>
                           <td className="px-3 py-2">
                              {format(banner.createdAt, 'P')}
                           </td>
                           <td className="px-3 py-2">
                              {nf.format(banner.sortOrder)}
                           </td>
                           <td className="px-3 py-2">
                              <Actions
                                 id={banner.id}
                                 index={index}
                                 count={order.length}
                                 busy={busy}
                                 onMove={move}
                                 onDelete={setTarget}
                              />
                           </td>
                        </tr>
                     )
                  })}
               </tbody>
            </table>
         </div>
         <ul className="grid gap-2 md:hidden">
            {banners.map((banner) => {
               const index = order.findIndex((item) => item.id === banner.id)
               return (
                  <li
                     key={banner.id}
                     className="rounded-xl border border-border bg-card p-3"
                  >
                     <div className="flex items-start gap-3">
                        <Image
                           src={banner.image}
                           alt=""
                           width={80}
                           height={48}
                           className="h-12 w-20 shrink-0 rounded-md object-cover"
                        />
                        <div className="min-w-0 flex-1">
                           <div className="flex items-start justify-between gap-2">
                              <span className="truncate text-sm font-semibold">
                                 {banner.label}
                              </span>
                              <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">
                                 {format(banner.createdAt, 'P')}
                              </span>
                           </div>
                           <p className="mt-1 truncate text-2xs text-muted-foreground">
                              {banner.categories
                                 .map((category) => category.title)
                                 .join('، ') || t('noCategory')}
                           </p>
                        </div>
                     </div>
                     <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                        <div className="flex flex-wrap items-center gap-2">
                           <StatusCell isActive={banner.isActive} />
                           <span className="text-2xs tabular-nums text-muted-foreground">
                              {t('colSort')}: {nf.format(banner.sortOrder)}
                           </span>
                        </div>
                        <Actions
                           id={banner.id}
                           index={index}
                           count={order.length}
                           busy={busy}
                           onMove={move}
                           onDelete={setTarget}
                        />
                     </div>
                  </li>
               )
            })}
         </ul>
         {target ? (
            <AlertModal
               isOpen
               onClose={() => {
                  setTarget(null)
               }}
               onConfirm={() => {
                  void remove(target)
               }}
               loading={busy}
            />
         ) : null}
      </>
   )
}

function Actions({
   id,
   index,
   count,
   busy,
   onMove,
   onDelete,
}: Readonly<{
   id: string
   index: number
   count: number
   busy: boolean
   onMove: (index: number, offset: number) => Promise<void>
   onDelete: (id: string) => void
}>) {
   const t = useTranslations('adminBanners')
   const common = useTranslations('common')
   return (
      <div className="flex items-center gap-1">
         <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={busy || index <= 0}
            aria-label={t('moveUp')}
            title={t('moveUp')}
            onClick={() => {
               void onMove(index, -1)
            }}
         >
            <ChevronUpIcon className="h-4 w-4" />
         </Button>
         <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={busy || index < 0 || index >= count - 1}
            aria-label={t('moveDown')}
            title={t('moveDown')}
            onClick={() => {
               void onMove(index, 1)
            }}
         >
            <ChevronDownIcon className="h-4 w-4" />
         </Button>
         <Button asChild size="icon" variant="ghost">
            <Link
               href={`/admin/banners/${id}`}
               aria-label={common('edit')}
               title={common('edit')}
            >
               <EditIcon className="h-4 w-4" />
            </Link>
         </Button>
         <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={busy}
            aria-label={common('delete')}
            title={common('delete')}
            onClick={() => {
               onDelete(id)
            }}
         >
            <TrashIcon className="h-4 w-4 text-destructive" />
         </Button>
      </div>
   )
}
