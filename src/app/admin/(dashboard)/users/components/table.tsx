'use client'
import { Badge } from '@/components/admin/ui/badge'
import {
   StatusBadge,
   userStatusTone,
} from '@/components/admin/ui/status-badge'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import * as React from 'react'

import { BulkBar } from './bulk-bar'

import { UserRowMenu, type UserRowAction } from './row-menu'

export interface UserColumn {
   id: string
   name: string | null
   email: string | null
   phone: string | null
   type: 'owner' | 'customer'
   orders: number | null
   /** Derived on the server so the table does not need the three flags. */
   status: ReturnType<typeof userStatusTone>
   createdAt: Date
   canEdit: boolean
   /** What the *reader* may do; computed on the server. */
   actions: UserRowAction[]
}

/** `۱۴۰۳/۰۵/۱۲` — the calendar the rest of the panel uses. */
const dateFormatter = new Intl.DateTimeFormat('fa-IR', {
   year: 'numeric',
   month: '2-digit',
   day: '2-digit',
})

function StatusCell({ item }: Readonly<{ item: UserColumn }>) {
   const t = useTranslations('adminUsers')
   return (
      <StatusBadge status={USER_STATUS_BADGE[item.status]} dot>
         {t(`status_${item.status}`)}
      </StatusBadge>
   )
}

/**
 * The three user states map onto `StatusBadge`'s five tones here, once, so the
 * desktop table and the mobile card cannot disagree about what "banned" looks
 * like.
 */
/** Whether a row offers at least one action that changes the account. */
function canBeChanged(actions: UserRowAction[]): boolean {
   return actions.some(
      (action) => action !== 'view' && action !== 'edit'
   )
}

const USER_STATUS_BADGE = {
   active: 'success',
   unverified: 'warning',
   banned: 'danger',
} as const
export function UsersTable({
   data,
   hasActiveFilters = false,
}: Readonly<{ data: UserColumn[]; hasActiveFilters?: boolean }>) {
   const t = useTranslations('adminUsers')

   /* Selected ids, as a set-like array. Kept here rather than in the page
      because the checkboxes are here; the bar is rendered alongside the table so
      it can reach them.

      A row is selectable when the reader may *change* it, not merely open it.
      `view` is on every row, so testing `actions.length > 0` selected everything
      — including accounts whose only other action is `edit` on the reader's own
      row, which the bulk route would then refuse one by one after the operator
      had picked forty. */
   const [selected, setSelected] = React.useState<string[]>([])
   const selectable = data.filter((item) => canBeChanged(item.actions))
   const allSelected =
      selectable.length > 0 &&
      selectable.every((item) => selected.includes(item.id))

   const toggle = (id: string) => {
      setSelected((current) =>
         current.includes(id)
            ? current.filter((entry) => entry !== id)
            : [...current, id]
      )
   }

   const toggleAll = () => {
      setSelected(allSelected ? [] : selectable.map((item) => item.id))
   }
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
                        'select',
                        t('colName'),
                        t('colType'),
                        t('colStatus'),
                        t('colEmail'),
                        t('colPhone'),
                        t('colJoined'),
                        t('colOrders'),
                        t('colActions'),
                     ].map((heading) => (
                        <th
                           key={heading}
                           scope="col"
                           className="px-3 py-2.5 text-start"
                        >
                           {heading === 'select' ? (
                              <input
                                 type="checkbox"
                                 aria-label={t('bulkSelectAll')}
                                 checked={allSelected}
                                 disabled={selectable.length === 0}
                                 onChange={toggleAll}
                              />
                           ) : (
                              heading
                           )}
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
                        <td className="px-3 py-3">
                           {canBeChanged(item.actions) ? (
                              <input
                                 type="checkbox"
                                 aria-label={t('bulkSelectRow', {
                                    name: item.name || item.email || item.id,
                                 })}
                                 checked={selected.includes(item.id)}
                                 onChange={() => {
                                    toggle(item.id)
                                 }}
                              />
                           ) : null}
                        </td>
                        <td className="px-3 py-3 font-semibold">
                           {item.name || '—'}
                        </td>
                        <td className="px-3 py-3">
                           <Badge
                              tone={
                                 item.type === 'owner' ? 'success' : 'neutral'
                              }
                           >
                              {t(item.type)}
                           </Badge>
                        </td>
                        <td className="px-3 py-3">
                           <StatusCell item={item} />
                        </td>
                        <td className="px-3 py-3">{item.email || '—'}</td>
                        <td className="px-3 py-3">{item.phone || '—'}</td>
                        <td className="px-3 py-3 tabular-nums text-muted-foreground">
                           {dateFormatter.format(item.createdAt)}
                        </td>
                        <td className="px-3 py-3">
                           <OrderLink item={item} />
                        </td>
                        <td className="px-3 py-3">
                           <UserRowMenu
                              id={item.id}
                              type={item.type}
                              isBanned={item.status === 'banned'}
                              actions={item.actions}
                           />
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
                  <div className="flex items-center justify-between gap-2">
                     <h3 className="font-semibold">{item.name || '—'}</h3>
                     {canBeChanged(item.actions) ? (
                        <input
                           type="checkbox"
                           aria-label={t('bulkSelectRow', {
                              name: item.name || item.email || item.id,
                           })}
                           checked={selected.includes(item.id)}
                           onChange={() => {
                              toggle(item.id)
                           }}
                        />
                     ) : null}
                     <Badge
                        tone={item.type === 'owner' ? 'success' : 'neutral'}
                     >
                        {t(item.type)}
                     </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                     {item.email || '—'} · {item.phone || '—'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                     <StatusCell item={item} />
                     <span className="text-xs tabular-nums text-muted-foreground">
                        {dateFormatter.format(item.createdAt)}
                     </span>
                  </div>
                  <OrderLink item={item} />
                  <UserRowMenu
                     id={item.id}
                     type={item.type}
                     isBanned={item.status === 'banned'}
                     actions={item.actions}
                  />
               </article>
            ))}
         </div>
         <BulkBar
            selectedIds={selected}
            onClear={() => {
               setSelected([])
            }}
         />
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
