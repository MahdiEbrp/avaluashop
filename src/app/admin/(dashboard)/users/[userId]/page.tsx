import {
   Accordion,
   AccordionContent,
   AccordionItem,
   AccordionTrigger,
} from '@/components/admin/ui/accordion'
import { Card, CardContent } from '@/components/admin/ui/card'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import prisma from '@/lib/prisma'
import { format } from 'date-fns-jalali'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'

import type { OrderColumn } from '../../orders/components/table'
import { OrderTable } from '../../orders/components/table'
import { UserForm } from './components/user-form'

export const dynamic = 'force-dynamic'

type AdminUser = NonNullable<Awaited<ReturnType<typeof loadUser>>>
type OrderRow = AdminUser['orders'][number]

async function loadUser(userId: string) {
   return prisma.user.findUnique({
      where: {
         id: userId,
      },
      include: {
         addresses: true,
         payments: true,
         orders: {
            include: {
               orderItems: {
                  include: {
                     product: true,
                  },
               },
            },
         },
      },
   })
}

const UserPage = async ({
   params,
}: {
   params: Promise<{ userId: string }>
}) => {
   const [{ userId }, t, ordersT, commonT] = await Promise.all([
      params,
      getTranslations('adminUsers'),
      getTranslations('adminOrders'),
      getTranslations('common'),
   ])

   const loadedUser = await loadUser(userId)

   /* A stale admin link (or a hand-typed id) used to reach the render and blow up
      on `user.orders`; the store-front pages already answer this with a 404. */
   if (!loadedUser) notFound()

   /* Re-bound explicitly: the nested render helpers below read `user`, and TS
      does not carry a narrowing of the outer variable into those closures. */
   const user: AdminUser = loadedUser

   const nf = new Intl.NumberFormat('fa-IR')

   function OrdersCard() {
      const { orders } = user

      const formattedOrders: OrderColumn[] = orders.map((order: OrderRow) => {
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
         <Card className="my-4 p-2">
            <CardContent>
               <Accordion type="single" collapsible className="w-full">
                  <AccordionItem value="item-2">
                     <AccordionTrigger>
                        <div className="block">
                           <h2 className="text-lg font-bold tracking-normal text-start">
                              {t('ordersHistoryTitle')}
                           </h2>
                           <p className="text-sm font-light text-foreground/70 text-start">
                              {t('ordersHistoryDesc')}
                           </p>
                        </div>
                     </AccordionTrigger>
                     <AccordionContent>
                        <OrderTable data={formattedOrders} />
                     </AccordionContent>
                  </AccordionItem>
               </Accordion>
            </CardContent>
         </Card>
      )
   }

   function UserCard() {
      return (
         <Card className="my-4 p-2 pb-0">
            <CardContent>
               <Accordion type="single" collapsible className="w-full">
                  <AccordionItem value="item-2">
                     <AccordionTrigger>
                        <div className="block">
                           <h2 className="text-lg font-bold tracking-normal text-start">
                              {t('customerProfileTitle')}
                           </h2>
                           <p className="text-sm font-light text-foreground/70">
                              {t('customerProfileDesc')}
                           </p>
                        </div>
                     </AccordionTrigger>
                     <AccordionContent>
                        <UserForm initialData={user} />
                     </AccordionContent>
                  </AccordionItem>
               </Accordion>
            </CardContent>
         </Card>
      )
   }

   return (
      <div className="flex-col">
         <div className="flex-1 space-y-5 pb-12">
            <div className="flex items-center justify-between">
               <AdminPageHeader
                  title={t('detailTitle')}
                  description={t('detailDesc')}
               />
            </div>
            {UserCard()}
            {OrdersCard()}
         </div>
      </div>
   )
}

export default UserPage
