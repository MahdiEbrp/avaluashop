'use client'

import { AlertModal } from '@/components/admin/modals/alert-modal'
import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import type { BannerWithIncludes } from '@/types/prisma'
import { format } from 'date-fns-jalali'
import {
   ChevronDownIcon,
   ChevronUpIcon,
   EditIcon,
   TrashIcon,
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
         <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            {hasActiveFilters ? (
               <>
                  {t('noMatches')}{' '}
                  <Link
                     className="text-primary underline"
                     href="/admin/banners"
                  >
                     {t('filterClear')}
                  </Link>
               </>
            ) : (
               t('emptyState')
            )}
         </div>
      )
   return (
      <>
         <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <table className="w-full min-w-200 text-sm">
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
                        <tr key={banner.id} className="hover:bg-muted/30">
                           <td className="px-3 py-3">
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
                           <td className="px-3 py-3">
                              <Badge
                                 tone={
                                    banner.isActive ? 'success' : 'secondary'
                                 }
                              >
                                 {banner.isActive
                                    ? t('statusActive')
                                    : t('statusInactive')}
                              </Badge>
                           </td>
                           <td className="px-3 py-3 text-muted-foreground">
                              {banner.categories
                                 .map((category) => category.title)
                                 .join('، ') || t('noCategory')}
                           </td>
                           <td className="px-3 py-3">
                              {format(banner.createdAt, 'P')}
                           </td>
                           <td className="px-3 py-3">
                              {nf.format(banner.sortOrder)}
                           </td>
                           <td className="px-3 py-3">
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
         <div className="space-y-3 md:hidden">
            {banners.map((banner) => {
               const index = order.findIndex((item) => item.id === banner.id)
               return (
                  <article
                     key={banner.id}
                     className="space-y-3 rounded-xl border border-border bg-card p-4"
                  >
                     <div className="flex gap-3">
                        <Image
                           src={banner.image}
                           alt=""
                           width={80}
                           height={48}
                           className="h-12 w-20 rounded-md object-cover"
                        />
                        <div>
                           <h3 className="font-semibold">{banner.label}</h3>
                           <Badge
                              tone={banner.isActive ? 'success' : 'secondary'}
                           >
                              {banner.isActive
                                 ? t('statusActive')
                                 : t('statusInactive')}
                           </Badge>
                        </div>
                     </div>
                     <p className="text-xs text-muted-foreground">
                        {banner.categories
                           .map((category) => category.title)
                           .join('، ') || t('noCategory')}{' '}
                        · {format(banner.createdAt, 'P')} · {t('colSort')}:{' '}
                        {nf.format(banner.sortOrder)}
                     </p>
                     <Actions
                        id={banner.id}
                        index={index}
                        count={order.length}
                        busy={busy}
                        onMove={move}
                        onDelete={setTarget}
                     />
                  </article>
               )
            })}
         </div>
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
            onClick={() => {
               void onMove(index, 1)
            }}
         >
            <ChevronDownIcon className="h-4 w-4" />
         </Button>
         <Button asChild size="icon" variant="outline">
            <Link href={`/admin/banners/${id}`} aria-label={common('edit')}>
               <EditIcon className="h-4 w-4" />
            </Link>
         </Button>
         <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={busy}
            aria-label={common('delete')}
            onClick={() => {
               onDelete(id)
            }}
         >
            <TrashIcon className="h-4 w-4 text-destructive" />
         </Button>
      </div>
   )
}
