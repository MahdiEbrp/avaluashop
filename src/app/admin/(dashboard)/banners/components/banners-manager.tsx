'use client'

import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import { Button } from '@/components/admin/ui/button'
import { Badge } from '@/components/admin/ui/badge'
import { BannerForm } from './banner-form'
import type { BannerCategoryOption } from './banner-form-fields'
import type { BannerWithIncludes } from '@/types/prisma'
import messages from '@/message/fa.json'
import { format } from 'date-fns-jalali'
import {
   ChevronDownIcon,
   ChevronUpIcon,
   EditIcon,
   PlusIcon,
   Trash,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { toast } from 'react-hot-toast'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminBanners',
})
const commonT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})
const nf = new Intl.NumberFormat('fa-IR')

interface BannersManagerProps {
   banners: BannerWithIncludes[]
   categories?: BannerCategoryOption[]
}

export function BannersManager({
   banners,
   categories = [],
}: Readonly<BannersManagerProps>) {
   const router = useRouter()
   const [editing, setEditing] = useState<BannerWithIncludes | null>(null)
   const [creating, setCreating] = useState(false)
   const [busyId, setBusyId] = useState<string | null>(null)
   const [deletingId, setDeletingId] = useState<string | null>(null)

   const refresh = useCallback(() => {
      router.refresh()
   }, [router])

   const active = banners.filter((banner) => banner.isActive).length
   const linked = banners.filter((banner) => banner.categories.length > 0).length

   const sorted = banners.toSorted(
      (a, b) => a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime()
   )

   const move = async (banner: BannerWithIncludes, offset: number) => {
      const index = sorted.findIndex((item) => item.id === banner.id)
      const target = sorted[index + offset]
      /* v8 ignore next -- the move buttons are disabled at both edges of the list */
      if (!target) return
      try {
         setBusyId(banner.id)
         const response = await fetch('/api/admin/banners/reorder', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               items: [
                  { id: banner.id, sortOrder: target.sortOrder },
                  { id: target.id, sortOrder: banner.sortOrder },
               ],
            }),
         })
         if (!response.ok) throw new Error(`reorder failed ${response.status}`)
         refresh()
      } catch {
         toast.error(t('reorderFailedToast'))
      } finally {
         setBusyId(null)
      }
   }

   const remove = async (banner: BannerWithIncludes) => {
      try {
         setDeletingId(banner.id)
         const response = await fetch(`/api/admin/banners/${banner.id}`, {
            method: 'DELETE',
         })
         if (!response.ok) throw new Error(`delete failed ${response.status}`)
         toast.success(t('deletedToast'))
         refresh()
      } catch {
         toast.error(t('deleteFailedToast'))
      } finally {
         setDeletingId(null)
      }
   }

   return (
      <div className="my-6 space-y-4">
         <AdminPageHeader
            title={t('pageTitle', { count: nf.format(banners.length) })}
            description={t('pageDescription')}
            actions={
               <Button
                  type="button"
                  onClick={() => {
                     setCreating(true)
                  }}
               >
                  <PlusIcon className="me-2 h-4 w-4" aria-hidden="true" />
                  {t('addNew')}
               </Button>
            }
         />

         <AdminStats
            items={[
               { id: 'total', label: t('statsTotal'), value: nf.format(banners.length) },
               {
                  id: 'active',
                  label: t('statsActive'),
                  value: nf.format(active),
                  tone: 'success',
               },
               {
                  id: 'linked',
                  label: t('statsLinked'),
                  value: nf.format(linked),
               },
            ]}
         />

         {sorted.length === 0 ? (
            <p className="rounded-xl border border-border py-12 text-center text-sm text-muted-foreground">
               {t('emptyState')}
            </p>
         ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
               {sorted.map((banner, index) => (
                  <li
                     key={banner.id}
                     className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
                  >
                     <div className="relative h-36 w-full bg-secondary">
                        <Image
                           src={banner.image}
                           alt=""
                           fill
                           sizes="(max-width: 640px) 100vw, 33vw"
                           className="object-cover"
                        />
                        <Badge
                           tone={banner.isActive ? 'success' : 'secondary'}
                           className="absolute start-2 top-2"
                        >
                           {banner.isActive ? t('statusActive') : t('statusInactive')}
                        </Badge>
                        <span className="absolute end-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-3xs tabular-nums text-white">
                           #{index + 1}
                        </span>
                     </div>
                     <div className="space-y-2 p-3">
                        <div className="flex items-start justify-between gap-2">
                           <div className="min-w-0">
                              <h3 className="truncate text-sm font-bold">{banner.label}</h3>
                              <p className="text-2xs text-muted-foreground">
                                 {format(banner.createdAt, 'P')}
                              </p>
                           </div>
                           <span
                              className="text-2xs tabular-nums text-muted-foreground"
                              title={t('sortOrderLabel')}
                           >
                              ⇅ {nf.format(banner.sortOrder)}
                           </span>
                        </div>
                        {banner.categories.length > 0 ? (
                           <p className="truncate text-2xs text-muted-foreground">
                              {banner.categories.map((category) => category.title).join('، ')}
                           </p>
                        ) : null}
                        <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                           <div className="flex items-center gap-1">
                              <Button
                                 type="button"
                                 size="icon"
                                 variant="ghost"
                                 disabled={busyId === banner.id || index === 0}
                                 aria-label={t('moveUp')}
                                 title={t('moveUp')}
                                 onClick={() => {
                                    void move(banner, -1)
                                 }}
                              >
                                 <ChevronUpIcon className="h-4 w-4" />
                              </Button>
                              <Button
                                 type="button"
                                 size="icon"
                                 variant="ghost"
                                 disabled={busyId === banner.id || index === sorted.length - 1}
                                 aria-label={t('moveDown')}
                                 title={t('moveDown')}
                                 onClick={() => {
                                    void move(banner, 1)
                                 }}
                              >
                                 <ChevronDownIcon className="h-4 w-4" />
                              </Button>
                           </div>
                           <div className="flex items-center gap-1">
                              <Button
                                 type="button"
                                 size="icon"
                                 variant="outline"
                                 aria-label={commonT('edit')}
                                 title={commonT('edit')}
                                 onClick={() => {
                                    setEditing(banner)
                                 }}
                              >
                                 <EditIcon className="h-4 w-4" />
                              </Button>
                              <Button
                                 type="button"
                                 size="icon"
                                 variant="ghost"
                                 disabled={deletingId === banner.id}
                                 aria-label={commonT('delete')}
                                 title={commonT('delete')}
                                 onClick={() => {
                                    void remove(banner)
                                 }}
                              >
                                 <Trash className="h-4 w-4 text-destructive" />
                              </Button>
                           </div>
                        </div>
                     </div>
                  </li>
               ))}
            </ul>
         )}

         <BannerForm
            inline={false}
            open={creating}
            onOpenChange={setCreating}
            initialData={null}
            categories={categories}
            onSaved={refresh}
         />
         <BannerForm
            inline={false}
            open={editing !== null}
            onOpenChange={(openState) => {
               /* v8 ignore next -- radix only emits close events for a controlled dialog */
               if (!openState) setEditing(null)
            }}
            initialData={editing}
            categories={categories}
            onSaved={refresh}
            onDeleted={refresh}
         />
      </div>
   )
}
