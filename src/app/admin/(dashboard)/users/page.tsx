import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { ExportCsvButton } from '@/components/admin/shared/export-csv-button'
import { AdminStats } from '@/components/admin/shared/stats'
import {
   USERS_PAGE_SIZE,
   type UsersSearchParams,
   buildUsersWhere,
   parseUsersQuery,
   usersListArgs,
   usersPageUrl,
} from '@/lib/admin/users'
import { userStatusTone } from '@/components/admin/ui/status-badge'
import { rolesOf } from '@/lib/admin-scope'
import { hasPermission, isPrimaryAdministrator } from '@/lib/permissions'
import prisma from '@/lib/prisma'
import {
   ShieldCheckIcon,
   UserRoundIcon,
   UserRoundXIcon,
   UsersIcon,
} from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { headers } from 'next/headers'
import Link from 'next/link'

import { UsersFilters } from './components/filters'
import { NewUserButton } from './components/new-user-button'
import type { UserRowAction } from './components/row-menu'
import { SegmentTabs } from './components/segment-tabs'
import { UsersTable } from './components/table'

export const dynamic = 'force-dynamic'
export default async function UsersPage({
   searchParams,
}: Readonly<{ searchParams?: Promise<UsersSearchParams> }> = {}) {
   const params = (await searchParams) ?? {}
   const query = parseUsersQuery(params)
   /* One query for the list and one for its count. The old version ran two
      searches (customers, administrators), merged the rows in JavaScript, sorted
      the merge, and sliced the page out of it — which held the whole table in
      memory and made `take` a lie: it limited each half, not the page. */
   const where = buildUsersWhere(query)
   const listArgs = usersListArgs(query)
   const [
      t,
      commonT,
      requestHeaders,
      totalUsers,
      totalAdmins,
      banned,
      total,
      rows,
   ] = await Promise.all([
      getTranslations('adminUsers'),
      getTranslations('common'),
      headers(),
      prisma.user.count({ where: { roles: { none: {} } } }),
      prisma.user.count({ where: { roles: { some: {} } } }),
      prisma.user.count({ where: { isBanned: true } }),
      prisma.user.count({ where }),
      prisma.user.findMany(listArgs),
   ])
   const currentAdmin = requestHeaders.get('x-user-id')
   /* What the *reader* may do, decided once. The row menu renders only these;
      every link it produces still hits a route that re-checks. */
   const viewerRoles = currentAdmin ? await rolesOf(currentAdmin) : []
   const canWrite = hasPermission(viewerRoles, 'users', 'write')
   const canErase = isPrimaryAdministrator(viewerRoles)
   /* The row's own actions. `view` needs only read, which the page already
      proved by rendering; the rest need `users` write. Erasing a customer is
      the primary-administrator call, because it destroys order history. */
   const actionsFor = (user: (typeof data)[number]) => {
      const actions: UserRowAction[] = ['view']
      if (!canWrite) return actions
      if (user.type === 'owner') {
         if (user.id === currentAdmin) actions.push('edit')
      } else {
         actions.push(user.status === 'banned' ? 'unban' : 'ban', 'resend')
         if (canErase) actions.push('erase')
      }
      return actions
   }
   const data = rows.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      createdAt: user.createdAt,
      /* `roles` decides whether the account is an administrator, not
         `isCustomer`: an administrator may carry both labels (D4), and the
         install wizard's owner has `isCustomer: false`, so the flag alone
         would list them as a customer. */
      type: user.roles.length > 0 ? ('owner' as const) : ('customer' as const),
      orders: user._count.orders,
      status: userStatusTone(user),
      canEdit: user.roles.length === 0 || user.id === currentAdmin,
   }))
   const rowsWithActions = data.map((user) => ({
      ...user,
      actions: actionsFor(user),
   }))
   const pages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE))
   const nf = new Intl.NumberFormat('fa-IR')
   return (
      <div className="space-y-4 py-5 sm:py-6">
         <AdminPageHeader
            title={t('pageTitle', { count: nf.format(total) })}
            description={t('pageDescription')}
         />
         <AdminStats
            items={[
               {
                  id: 'total',
                  label: t('statsTotal'),
                  value: nf.format(totalUsers + totalAdmins),
                  icon: UsersIcon,
               },
               {
                  id: 'customers',
                  label: t('statsCustomers'),
                  value: nf.format(totalUsers),
                  icon: UserRoundIcon,
               },
               {
                  id: 'owners',
                  label: t('statsAdmins'),
                  value: nf.format(totalAdmins),
                  icon: ShieldCheckIcon,
               },
               {
                  id: 'banned',
                  label: t('statsBanned'),
                  value: nf.format(banned),
                  tone: 'warning',
                  icon: UserRoundXIcon,
               },
            ]}
         />
         <div className="flex justify-end gap-2">
            {canWrite ? (
               <NewUserButton canCreateAdmin={canErase} />
            ) : null}
            <ExportCsvButton
               count={total}
               params={{
                  ...(query.q ? { q: query.q } : {}),
                  ...(query.type ? { type: query.type } : {}),
               }}
               endpoint="/api/admin/users/export"
               filename="users.csv"
               label={t('exportCsv', { count: nf.format(total) })}
            />
         </div>
         <SegmentTabs
            active={query.type ?? 'all'}
            counts={{
               all: totalUsers + totalAdmins,
               customers: totalUsers,
               admins: totalAdmins,
               banned,
            }}
            search={query.q}
         />
         <UsersFilters />
         <UsersTable
            data={rowsWithActions}
            hasActiveFilters={Boolean(query.q || query.type)}
         />
         <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
               {t('pageOf', {
                  page: nf.format(query.page),
                  totalPages: nf.format(pages),
               })}
            </span>
            <div className="flex gap-2">
               {query.page > 1 ? (
                  <Link
                     className="rounded-lg border px-3 py-2"
                     href={usersPageUrl(params, query.page - 1)}
                  >
                     {commonT('previous')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-lg border px-3 py-2 text-muted-foreground/60"
                  >
                     {commonT('previous')}
                  </span>
               )}
               {query.page < pages ? (
                  <Link
                     className="rounded-lg border px-3 py-2"
                     href={usersPageUrl(params, query.page + 1)}
                  >
                     {commonT('next')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-lg border px-3 py-2 text-muted-foreground/60"
                  >
                     {commonT('next')}
                  </span>
               )}
            </div>
         </div>
      </div>
   )
}
