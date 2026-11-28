'use client'

import { Button } from '@/components/admin/ui/button'
import { Checkbox } from '@/components/admin/ui/checkbox'
import {
   Form,
   FormControl,
   FormDescription,
   FormField,
   FormItem,
   FormLabel,
   FormMessage,
} from '@/components/admin/ui/form'
import { Input } from '@/components/admin/ui/input'
import type { UserWithIncludes } from '@/types/prisma'
import { zodResolver } from '@hookform/resolvers/zod'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'react-hot-toast'
import * as z from 'zod'

const formSchema = z.object({
   name: z.string().min(1),
   email: z.string().min(1),
   phone: z.string().min(1),
   isBanned: z.boolean().default(false).optional(),
})

type UserFormValues = z.infer<typeof formSchema>

interface UserFormProps {
   initialData: UserWithIncludes | null
}

export const UserForm: React.FC<UserFormProps> = ({ initialData }) => {
   const params = useParams()
   const router = useRouter()

   const [loading, setLoading] = useState(false)

   const toastMessage = 'اطلاعات مشتری به‌روزرسانی شد.'
   const action = 'ذخیره تغییرات'

   const defaultValues = initialData
      ? {
           ...initialData,
        }
      : {
           name: '---',
           phone: '---',
           email: '---',
           isBanned: false,
        }

   const form = useForm<UserFormValues>({
      resolver: zodResolver(formSchema),
      defaultValues,
   })

   const onSubmit = async (data: UserFormValues) => {
      try {
         setLoading(true)

         /* These rows already exist — the admin panel edits, it never creates a
            user, an order or a payment out of thin air. */
         const response = await fetch(
            `/api/admin/users/${String(params.userId)}`,
            {
               method: 'PATCH',
               headers: { 'content-type': 'application/json' },
               body: JSON.stringify(data),
               cache: 'no-store',
            }
         )

         /* A failed PATCH has to be visible: silently claiming success is how a
            broken control stays broken for months. */
         if (!response.ok) {
            const problem = await response.json().catch(() => null)
            throw new Error(problem?.message ?? `${response.status}`)
         }

         router.refresh()
         router.push(`/admin/users`)
         toast.success(toastMessage)
      } catch (error) {
         toast.error(
            error instanceof Error
               ? error.message
               : 'خطایی رخ داد. دوباره تلاش کنید.'
         )
      } finally {
         setLoading(false)
      }
   }

   return (
      <Form {...form}>
         <form
            onSubmit={(event) => {
               void form.handleSubmit(onSubmit)(event)
            }}
            className="space-y-2 w-full"
         >
            <FormField
               control={form.control}
               name="name"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>نام و نام خانوادگی</FormLabel>
                     <FormControl>
                        <Input
                           disabled={loading}
                           placeholder="نام کامل"
                           {...field}
                        />
                     </FormControl>
                     <FormMessage />
                  </FormItem>
               )}
            />
            <FormField
               control={form.control}
               name="email"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>ایمیل</FormLabel>
                     <FormControl>
                        <Input
                           disabled={loading}
                           placeholder="ایمیل"
                           {...field}
                        />
                     </FormControl>
                     <FormMessage />
                  </FormItem>
               )}
            />
            <FormField
               control={form.control}
               name="phone"
               render={({ field }) => (
                  <FormItem>
                     <FormLabel>شماره تماس</FormLabel>
                     <FormControl>
                        <Input
                           disabled={loading}
                           placeholder="شماره تماس"
                           {...field}
                        />
                     </FormControl>
                     <FormMessage />
                  </FormItem>
               )}
            />
            <FormField
               control={form.control}
               name="isBanned"
               render={({ field }) => (
                  <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                     <FormControl>
                        <Checkbox
                           checked={field.value}
                           onCheckedChange={field.onChange}
                        />
                     </FormControl>
                     <div className="space-y-1 leading-none">
                        <FormLabel>مسدود کردن کاربر</FormLabel>
                        <FormDescription>
                           در صورت فعال بودن، این کاربر امکان ثبت دیدگاه یا
                           سفارش جدید را نخواهد داشت.
                        </FormDescription>
                     </div>
                  </FormItem>
               )}
            />

            <Button disabled={loading} className="ml-auto" type="submit">
               {action}
            </Button>
         </form>
      </Form>
   )
}
