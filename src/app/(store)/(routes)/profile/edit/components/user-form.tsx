'use client'

import { Button } from '@/components/ui/button'
import {
   Form,
   FormControl,
   FormField,
   FormItem,
   FormLabel,
   FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import type { UserWithIncludes } from '@/types/prisma'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { type Resolver, useForm } from 'react-hook-form'
import { toast } from 'react-hot-toast'
import * as z from 'zod'

const formSchema = z.object({
   name: z.string().trim().min(1).max(120),
   email: z.string().min(1),
   phone: z.string().min(1),
})

type UserFormValues = z.infer<typeof formSchema>

interface UserFormProps {
   initialData: UserWithIncludes | null
}

export const UserForm: React.FC<UserFormProps> = ({ initialData }) => {
   const t = useTranslations('profile')
   const commonT = useTranslations('common')
   const router = useRouter()

   const [loading, setLoading] = useState(false)

   const toastMessage = t('userUpdated')
   const action = commonT('saveChanges')

   /* Projected, not spread: the row carries relations the form never edits. */
   const defaultValues: UserFormValues = initialData
      ? {
           name: initialData.name ?? '',
           email: initialData.email ?? '',
           phone: initialData.phone ?? '',
        }
      : {
           name: '---',
           phone: '---',
           email: '---',
        }

   const form = useForm<UserFormValues>({
      /* zodResolver re-infers TFieldValues from the schema, which then
         disagrees with the explicit `UserFormValues`; the same cast the
         payment form uses keeps the form typed and the resolver honest. */
      resolver: zodResolver(formSchema) as unknown as Resolver<UserFormValues>,
      defaultValues,
   })

   const onSubmit = async (data: UserFormValues) => {
      try {
         setLoading(true)

         const response = await fetch('/api/profile', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: data.name }),
            cache: 'no-store',
         })

         if (!response.ok) {
            throw new Error('PROFILE_UPDATE_FAILED')
         }

         router.refresh()
         toast.success(toastMessage)
      } catch {
         toast.error(commonT('genericError'))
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
                     <FormLabel>{t('fullNameLabel')}</FormLabel>
                     <FormControl>
                        <Input
                           disabled={loading}
                           placeholder={t('fullNamePlaceholder')}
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
                     <FormLabel>{t('emailLabel')}</FormLabel>
                     <FormControl>
                        <Input
                           disabled
                           placeholder={t('emailLabel')}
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
                     <FormLabel>{t('mobileLabel')}</FormLabel>
                     <FormControl>
                        <Input
                           disabled
                           placeholder={t('mobileLabel')}
                           {...field}
                        />
                     </FormControl>
                     <FormMessage />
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
