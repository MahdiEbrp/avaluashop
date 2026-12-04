'use client'
import { Badge } from '@/components/admin/ui/badge'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

export interface UserColumn {
   id: string
   name: string | null
   email: string | null
   phone: string | null
   type: 'owner' | 'customer'
   orders: number | null
   canEdit: boolean
}
export function UsersTable({
   data,
   hasActiveFilters = false,
}: Readonly<{ data: UserColumn[]; hasActiveFilters?: boolean }>) {
   const t = useTranslations('adminUsers')
   if (data.length === 0)
      return (
         <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            {hasActiveFilters ? (
               <>
                  {t('noMatches')}{' '}
                  <Link className="text-primary underline" href="/admin/users">
                     {t('filterClear')}
                  </Link>
               </>
            ) : (
               t('empty')
            )}
         </div>
      )
   return (
      <>
         <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <table className="w-full min-w-200 text-sm">
               <thead className="bg-secondary/50 text-2xs font-semibold text-muted-foreground">
                  <tr>
                     {[
                        t('colName'),
                        t('colType'),
                        t('colEmail'),
                        t('colPhone'),
                        t('colOrders'),
                        t('colActions'),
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
                  {data.map((item) => (
                     <tr
                        key={`${item.type}:${item.id}`}
                        className="hover:bg-muted/30"
                     >
                        <td className="px-3 py-3 font-semibold">
                           {item.name || '—'}
                        </td>
                        <td className="px-3 py-3">
                           <Badge
                              tone={
                                 item.type === 'owner' ? 'success' : 'secondary'
                              }
                           >
                              {t(item.type)}
                           </Badge>
                        </td>
                        <td className="px-3 py-3">{item.email || '—'}</td>
                        <td className="px-3 py-3">{item.phone || '—'}</td>
                        <td className="px-3 py-3">
                           <OrderLink item={item} />
                        </td>
                        <td className="px-3 py-3">
                           <EditLink item={item} />
                        </td>
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>
         <div className="space-y-3 md:hidden">
            {data.map((item) => (
               <article
                  key={`${item.type}:${item.id}`}
                  className="space-y-2 rounded-xl border border-border bg-card p-4"
               >
                  <div className="flex items-center justify-between">
                     <h3 className="font-semibold">{item.name || '—'}</h3>
                     <Badge
                        tone={item.type === 'owner' ? 'success' : 'secondary'}
                     >
                        {t(item.type)}
                     </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                     {item.email || '—'} · {item.phone || '—'}
                  </p>
                  <OrderLink item={item} />
                  <EditLink item={item} />
               </article>
            ))}
         </div>
      </>
   )
}
function OrderLink({ item }: Readonly<{ item: UserColumn }>) {
   const t = useTranslations('adminUsers')
   if (item.type === 'owner') return <span>—</span>
   return (
      <Link
         className="text-primary underline"
         href={`/admin/orders?userId=${encodeURIComponent(item.id)}`}
      >
         {t('ordersBadge', {
            count: new Intl.NumberFormat('fa-IR').format(item.orders ?? 0),
         })}
      </Link>
   )
}
function EditLink({ item }: Readonly<{ item: UserColumn }>) {
   const t = useTranslations('adminUsers')
   if (!item.canEdit)
      return (
         <span className="text-xs text-muted-foreground">
            {t('ownerSelfOnly')}
         </span>
      )
   return (
      <Link
         className="ms-2 text-primary underline"
         href={
            item.type === 'owner'
               ? `/admin/users/owners/${encodeURIComponent(item.id)}`
               : `/admin/users/${encodeURIComponent(item.id)}`
         }
      >
         {t('edit')}
      </Link>
   )
}
