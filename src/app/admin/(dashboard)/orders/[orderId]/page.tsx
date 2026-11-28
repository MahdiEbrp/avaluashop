import {
   Accordion,
   AccordionContent,
   AccordionItem,
   AccordionTrigger,
} from '@/components/admin/ui/accordion'
import { Card, CardContent, CardFooter } from '@/components/admin/ui/card'
import { Heading } from '@/components/admin/ui/heading'
import prisma from '@/lib/prisma'
import Link from 'next/link'

import { OrderForm } from './components/order-form'

export const dynamic = 'force-dynamic'

const ProductPage = async ({
   params,
}: {
   params: Promise<{ orderId: string }>
}) => {
   const { orderId } = await params

   const order = await prisma.order.findUnique({
      where: {
         id: orderId,
      },
      include: {
         address: true,
         discountCode: true,
         user: {
            include: {
               addresses: true,
               payments: true,
               orders: true,
            },
         },
         payments: {
            include: {
               provider: true,
            },
         },
         orderItems: {
            include: {
               product: {
                  include: {
                     brand: true,
                     categories: true,
                  },
               },
            },
         },
         refund: true,
      },
   })

   function UserCard() {
      return (
         <Card className="my-4 p-2 bg-muted-foreground/5">
            <CardContent>
               <Accordion type="single" collapsible className="w-full">
                  <AccordionItem value="item-2">
                     <AccordionTrigger>
                        <div className="block">
                           <h2 className="text-lg font-bold tracking-wider text-start">
                              اطلاعات مشتری
                           </h2>
                           <p className="text-sm font-light text-foreground/70">
                              مشخصات ثبت‌کننده سفارش.
                           </p>
                        </div>
                     </AccordionTrigger>
                     <AccordionContent>
                        <div className="block space-y-4">
                           <div className="grid w-full items-center">
                              <h3>نام و نام خانوادگی</h3>
                              <p className="text-muted-foreground">
                                 {order?.user?.name}
                              </p>
                           </div>
                           <div className="grid w-full items-center">
                              <h3>ایمیل</h3>
                              <p className="text-muted-foreground">
                                 {order?.user?.email}
                              </p>
                           </div>
                           <div className="grid w-full items-center">
                              <h3>شماره تماس</h3>
                              <p className="text-muted-foreground">
                                 {order?.user?.phone}
                              </p>
                           </div>
                        </div>
                     </AccordionContent>
                  </AccordionItem>
               </Accordion>
            </CardContent>
            <CardFooter>
               <Link
                  href={`/admin/users/${order?.user?.id}`}
                  className="text-sm underline text-muted-foreground transition-colors hover:text-primary"
               >
                  مشاهده پروفایل این مشتری
               </Link>
            </CardFooter>
         </Card>
      )
   }

   function EditOrderCard() {
      return (
         <Card className="my-4 p-2">
            <CardContent>
               <Accordion type="single" collapsible className="w-full">
                  <AccordionItem value="item-2">
                     <AccordionTrigger>
                        <div className="block">
                           <h2 className="text-lg font-bold tracking-wider text-start">
                              مدیریت وضعیت سفارش
                           </h2>
                           <p className="text-sm font-light text-foreground/70">
                              به‌روزرسانی وضعیت ارسال و کد رهگیری.
                           </p>
                        </div>
                     </AccordionTrigger>
                     <AccordionContent>
                        <OrderForm initialData={order} />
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
                  title="جزئیات سفارش"
                  description="اطلاعات مشتری و مدیریت وضعیت ارسال سفارش."
               />
            </div>
            {UserCard()}
            {EditOrderCard()}
         </div>
      </div>
   )
}

export default ProductPage
