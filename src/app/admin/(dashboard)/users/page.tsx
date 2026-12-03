import { Heading } from '@/components/admin/ui/heading'
import { Separator } from '@/components/admin/ui/separator'
import prisma from '@/lib/prisma'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import { type UserColumn, UsersTable } from './components/table'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 20

export default async function UsersPage({
   searchParams,
}: {
   searchParams?: Promise<{ page?: string }>
} = {}) {
   const params = (await searchParams) ?? {}
   const [t, commonT] = await Promise.all([
      getTranslations('adminUsers'),
      getTranslations('common'),
   ])
   const requestedPage = Number.parseInt(params.page ?? '1', 10)
   const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1

   const [totalUsers, users] = await Promise.all([
      prisma.user.count(),
      prisma.user.findMany({
         select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            _count: { select: { orders: true } },
         },
         take: PAGE_SIZE,
         skip: (page - 1) * PAGE_SIZE,
         orderBy: { createdAt: 'desc' },
      }),
   ])

   const totalPages = Math.max(1, Math.ceil(totalUsers / PAGE_SIZE))
   const nf = new Intl.NumberFormat('fa-IR')
   const formattedUsers: UserColumn[] = users.map((user) => ({
      id: user.id,
      name: user.name ?? '—',
      email: user.email ?? '—',
      phone: user.phone ?? '—',
      orders: user._count.orders,
   }))

   return (
      <div className="my-6 block space-y-4">
         <Heading
            title={t('pageTitle', { count: nf.format(totalUsers) })}
            description={t('pageDescription')}
         />
         <Separator />
         <UsersTable data={formattedUsers} />
         <div className="flex items-center justify-between text-sm">
            <span>
               {t('pageOf', {
                  page: nf.format(page),
                  totalPages: nf.format(totalPages),
               })}
            </span>
            <div className="flex gap-2">
               {page > 1 ? (
                  <Link
                     className="rounded-md border px-3 py-2"
                     href={`/admin/users?page=${page - 1}`}
                  >
                     {commonT('previous')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-md border px-3 py-2 text-muted-foreground"
                  >
                     {commonT('previous')}
                  </span>
               )}
               {page < totalPages ? (
                  <Link
                     className="rounded-md border px-3 py-2"
                     href={`/admin/users?page=${page + 1}`}
                  >
                     {commonT('next')}
                  </Link>
               ) : (
                  <span
                     aria-disabled="true"
                     className="rounded-md border px-3 py-2 text-muted-foreground"
                  >
                     {commonT('next')}
                  </span>
               )}
            </div>
         </div>
      </div>
   )
}
