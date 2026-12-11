import { Card, CardContent } from '@/components/admin/ui/card'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { StatusBadge, userStatusTone } from '@/components/admin/ui/status-badge'
import {
   AUDIT_PAGE_SIZE,
   activityFor,
   activityPageFrom,
   loadRelation,
   loadUser,
} from '@/lib/admin/user-detail'
import prisma from '@/lib/prisma'
import { format } from 'date-fns-jalali'
import { getTranslations } from 'next-intl/server'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'

import type { OrderColumn } from '../../orders/components/table'
import { OrderTable } from '../../orders/components/table'
import { AccessPanel } from './components/access-panel'
import { ActivityList } from './components/activity-list'
import { IdentityCard } from './components/identity-card'
import {
   AddressList,
   PaymentList,
   ReviewList,
} from './components/relation-lists'
import { SecurityPanel } from './components/security-panel'
import { isUserTab, UserTabs, type UserTab } from './components/tabs'
import { UserForm } from './components/user-form'

export const dynamic = 'force-dynamic'

const STATUS_BADGE = {
   active: 'success',
   unverified: 'warning',
   banned: 'danger',
} as const

const UserPage = async ({
   params,
   searchParams,
}: {
   params: Promise<{ userId: string }>
   searchParams?: Promise<{ tab?: string; page?: string }>
}) => {
   const [{ userId }, query, t, ordersT, commonT] = await Promise.all([
      params,
      searchParams ?? Promise.resolve({} as { tab?: string; page?: string }),
      getTranslations('adminUsers'),
      getTranslations('adminOrders'),
      getTranslations('common'),
   ])

   const user = await loadUser(userId)

   /* A stale admin link (or a hand-typed id) used to reach the render and blow up
      on `user.orders`; the store-front pages already answer this with a 404. */
   if (!user) notFound()

   const headerBag = await headers()
   const viewerId = headerBag.get('x-user-id')

   const isSelf = user.id === viewerId
   const tab: UserTab = isUserTab(query.tab) ? query.tab : 'overview'
   const nf = new Intl.NumberFormat('fa-IR')
   const status = userStatusTone(user)
   const isAdministrator = user.roles.length > 0

   const actorRoles = await viewerRoles(viewerId)

   const formattedOrders: OrderColumn[] = user.orders.map((order) => {
      const formattedDate = format(order.createdAt, 'P')
      return {
         id: order.id,
         number: ordersT('orderNumberItem', {
            number: nf.format(order.number),
         }),
         date: formattedDate,
         payable: commonT('toman', {
            amount: nf.format(Math.round(order.payable)),
         }),
         isPaid: order.isPaid,
         status: order.status,
         createdAt: formattedDate,
      }
   })

   return (
      <div className="space-y-5 pb-12">
         {/* The name, not «پرونده کاربر»: an administrator opening six files in
            six tabs needs to know which customer each one is without reading
            the body. */}
         <AdminPageHeader
            title={user.name || user.email || user.phone || t('unnamedUser')}
            description={t('joinedOn', {
               date: format(user.createdAt, 'P'),
            })}
            backHref="/admin/users"
            backLabel={t('backToList')}
         >
            <StatusBadge status={STATUS_BADGE[status]}>
               {t(`status_${status}`)}
            </StatusBadge>
            {isAdministrator ? (
               <span className="text-xs text-muted-foreground">
                  {user.roles.map((entry) => entry.role.labelKey).join(' · ')}
               </span>
            ) : null}
         </AdminPageHeader>

         <UserTabs
            active={tab}
            /* `security` is only meaningful on your own file. */
            hideSecurity={!isSelf}
            counts={{
               orders: user._count.orders,
               addresses: user._count.addresses,
               payments: user._count.payments,
               reviews: user._count.productReviews,
            }}
         />

         {tab === 'overview' ? (
            <>
               <Card className="p-4">
                  <CardContent className="space-y-4">
                     <UserForm initialData={user} />
                  </CardContent>
               </Card>
               <Card className="p-4">
                  <CardContent>
                     <h2 className="mb-3 text-sm font-semibold">
                        {t('identityTitle')}
                     </h2>
                     <IdentityCard
                        user={user}
                        t={(key) => t(key as never)}
                     />
                  </CardContent>
               </Card>
            </>
         ) : null}

         {tab === 'orders' ? (
            <Card className="p-2">
               <CardContent>
                  {user.orders.length === 0 ? (
                     <p className="p-6 text-center text-sm text-muted-foreground">
                        {t('noOrders')}
                     </p>
                  ) : (
                     <OrderTable data={formattedOrders} />
                  )}
                  {user._count.orders > user.orders.length ? (
                     /* The list is bounded to five; the count is the whole
                        history, so the difference is stated rather than
                        silently truncated. */
                     <p className="p-3 text-xs text-muted-foreground">
                        {t('moreOrders', {
                           count: nf.format(
                              user._count.orders - user.orders.length
                           ),
                        })}
                     </p>
                  ) : null}
               </CardContent>
            </Card>
         ) : null}

         {isRelationTab(tab) ? <RelationTab tab={tab} userId={user.id} /> : null}

         {tab === 'access' && isAdministrator ? (
            <Card className="p-4">
               <CardContent>
                  <AccessPanel
                     userId={user.id}
                     initialRoleIds={user.roles.map((entry) => entry.role.id)}
                     actorRoleIds={actorRoles}
                     isSelf={isSelf}
                  />
               </CardContent>
            </Card>
         ) : null}

         {tab === 'security' && isSelf ? (
            <SecurityPanel userId={user.id} />
         ) : null}

         {tab === 'activity' ? (
            <ActivityTab userId={user.id} rawPage={query.page} />
         ) : null}
      </div>
   )
}

const RELATION_TABS = ['addresses', 'payments', 'reviews'] as const

type RelationTabKey = (typeof RELATION_TABS)[number]

const isRelationTab = (tab: UserTab): tab is RelationTabKey =>
   (RELATION_TABS as readonly string[]).includes(tab)

/**
 * Addresses, payments and reviews — read on demand, one tab at a time.
 *
 * They used to be loaded by `loadUser` on every visit to every tab and rendered
 * nowhere (P4.3's note): the query cost was paid by the overview even though the
 * overview does not show an address. Now the tab that needs the rows is the only
 * thing that asks for them, bounded by `RELATION_PAGE_SIZE`.
 *
 * Each of the three is its own bounded query rather than one `include`: a
 * customer with four hundred orders has payments against most of them, and
 * loading all three relations to show one tab is the sort of page that times out
 * on a phone in a support call.
 */
async function RelationTab({
   tab,
   userId,
}: Readonly<{ tab: RelationTabKey; userId: string }>) {
   const result = await loadRelation(prisma, tab, userId)

   return (
      <Card className="p-3">
         <CardContent>
            {result.kind === 'addresses' ? <AddressList rows={result.rows} /> : null}
            {result.kind === 'payments' ? <PaymentList rows={result.rows} /> : null}
            {result.kind === 'reviews' ? <ReviewList rows={result.rows} /> : null}
         </CardContent>
      </Card>
   )
}

/**
 * The viewer's own roles, for the access tab's rank ceiling.
 *
 * `null` (no header) and an empty list both mean «no ceiling information», and
 * the panel treats that as rank 0 — every role disabled. Failing closed here is
 * the same direction the routes fail in.
 */
async function viewerRoles(viewerId: string | null): Promise<string[]> {
   if (!viewerId) return []
   const rows = await prisma.userRole.findMany({
      where: { userId: viewerId },
      select: { roleId: true },
   })
   return rows.map((entry) => entry.roleId)
}

/**
 * The activity tab.
 *
 * Both queries run in one `$transaction` so the count and the page come from the
 * same snapshot: computing the total separately lets a row written between the
 * two calls change the page count under the reader and show an empty "Older"
 * page that looks like deleted history.
 *
 * It is a component rather than inline JSX because it is the only tab that
 * loads anything, and keeping that load out of the page keeps the page's
 * branching readable.
 */
async function ActivityTab({
   userId,
   rawPage,
}: Readonly<{ userId: string; rawPage?: string }>) {
   const page = activityPageFrom(rawPage)
   const [rows, total] = await prisma.$transaction([
      prisma.auditLog.findMany(activityFor(userId, page)),
      prisma.auditLog.count({
         where: { entityType: 'User', entityId: userId },
      }),
   ])

   return (
      <Card className="p-4">
         <CardContent>
            <ActivityList
               rows={rows}
               page={page}
               total={total}
               pageSize={AUDIT_PAGE_SIZE}
            />
         </CardContent>
      </Card>
   )
}

export default UserPage
