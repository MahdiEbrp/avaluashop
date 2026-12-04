import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { AdminStats } from '@/components/admin/shared/stats'
import {
   USERS_PAGE_SIZE,
   type UsersSearchParams,
   ownerSearchWhere,
   parseUsersQuery,
   userSearchWhere,
   usersPageUrl,
} from '@/lib/admin/users'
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
import { UsersTable } from './components/table'

export const dynamic = 'force-dynamic'
export default async function UsersPage({
   searchParams,
}: Readonly<{ searchParams?: Promise<UsersSearchParams> }> = {}) {
   const params = (await searchParams) ?? {}
   const query = parseUsersQuery(params)
   const [
      t,
      commonT,
      requestHeaders,
      totalUsers,
      totalOwners,
      banned,
      matchingUsers,
      matchingOwners,
   ] = await Promise.all([
      getTranslations('adminUsers'),
      getTranslations('common'),
      headers(),
      prisma.user.count(),
      prisma.owner.count(),
      prisma.user.count({ where: { isBanned: true } }),
      query.type === 'owner'
         ? Promise.resolve(0)
         : prisma.user.count({ where: userSearchWhere(query.q) }),
      query.type === 'customer'
         ? Promise.resolve(0)
         : prisma.owner.count({ where: ownerSearchWhere(query.q) }),
   ])
   const total = matchingUsers + matchingOwners
   const take = Math.min(query.page * USERS_PAGE_SIZE, total)
   const [users, owners] = await Promise.all([
      matchingUsers > 0
         ? prisma.user.findMany({
              where: userSearchWhere(query.q),
              select: {
                 id: true,
                 name: true,
                 email: true,
                 phone: true,
                 createdAt: true,
                 _count: { select: { orders: true } },
              },
              take,
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
           })
         : [],
      matchingOwners > 0
         ? prisma.owner.findMany({
              where: ownerSearchWhere(query.q),
              select: {
                 id: true,
                 name: true,
                 email: true,
                 phone: true,
                 createdAt: true,
              },
              take,
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
           })
         : [],
   ])
   const currentOwner = requestHeaders.get('x-user-id')
   const data = [
      ...users.map((user) => ({
         ...user,
         type: 'customer' as const,
         orders: user._count.orders,
         canEdit: true,
      })),
      ...owners.map((owner) => ({
         ...owner,
         type: 'owner' as const,
         orders: null,
         canEdit: owner.id === currentOwner,
      })),
   ]
      .toSorted(
         (a, b) =>
            b.createdAt.getTime() - a.createdAt.getTime() ||
            a.id.localeCompare(b.id) ||
            a.type.localeCompare(b.type)
      )
      .slice((query.page - 1) * USERS_PAGE_SIZE, query.page * USERS_PAGE_SIZE)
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
                  value: nf.format(totalUsers + totalOwners),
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
                  label: t('statsOwners'),
                  value: nf.format(totalOwners),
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
         <UsersFilters />
         <UsersTable
            data={data}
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
