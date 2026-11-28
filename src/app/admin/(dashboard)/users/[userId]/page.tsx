import {
   Accordion,
   AccordionContent,
   AccordionItem,
   AccordionTrigger,
} from '@/components/admin/ui/accordion'
import { Card, CardContent } from '@/components/admin/ui/card'
import { Heading } from '@/components/admin/ui/heading'
import prisma from '@/lib/prisma'

import type { OrderColumn } from '../../orders/components/table'
import { OrderTable } from '../../orders/components/table'
import { UserForm } from './components/user-form'

export const dynamic = 'force-dynamic'

const UserPage = async ({
   params,
}: {
   params: Promise<{ userId: string }>
}) => {
   const { userId } = await params

   const user = await prisma.user.findUnique({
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

   function OrdersCard() {
      const { orders } = user

      const formattedOrders: OrderColumn[] = orders.map((order) => ({
         id: order.id,
         number: `سفارش #${new Intl.NumberFormat('fa-IR').format(order.number)}`,
         date: order.createdAt.toLocaleDateString('fa-IR'),
         payable: `${new Intl.NumberFormat('fa-IR').format(Math.round(order.payable))} تومان`,
         isPaid: order.isPaid,
         createdAt: order.createdAt.toLocaleDateString('fa-IR'),
      }))

      return (
         <Card className="my-4 p-2">
            <CardContent>
               <Accordion type="single" collapsible className="w-full">
                  <AccordionItem value="item-2">
                     <AccordionTrigger>
                        <div className="block">
                           <h2 className="text-lg font-bold tracking-wider text-start">
                              سوابق سفارش‌ها
                           </h2>
                           <p className="text-sm font-light text-foreground/70 text-start">
                              فهرست سفارش‌های ثبت‌شده توسط این مشتری.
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
                           <h2 className="text-lg font-bold tracking-wider text-start">
                              مشخصات مشتری
                           </h2>
                           <p className="text-sm font-light text-foreground/70">
                              ویرایش اطلاعات حساب و وضعیت دسترسی مشتری.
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
         <div className="flex-1 pt-6 pb-12">
            <div className="flex items-center justify-between">
               <Heading
                  title="پرونده مشتری"
                  description="اطلاعات حساب و سوابق سفارش‌های مشتری."
               />
            </div>
            {UserCard()}
            {OrdersCard()}
         </div>
      </div>
   )
}

export default UserPage
