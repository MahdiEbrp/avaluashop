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
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { type Resolver, useForm } from 'react-hook-form'

import { contactSchema } from '@/lib/admin/user-contact'
import { toast } from 'react-hot-toast'
import * as z from 'zod'

/**
 * The contact fields come from the shared rule, so the form and the PATCH
 * route cannot disagree about what "at least one of email or phone" means.
 * `isBanned` is edited here too but is not part of it — banning is an action,
 * not a contact detail.
 */
const formSchema = contactSchema.and(
   z.object({
      name: z.string().trim().min(1, 'نام لازم است.'),
      isBanned: z.boolean().default(false).optional(),
   })
)

type UserFormValues = z.infer<typeof formSchema>

/**
 * Only the fields this form edits.
 *
 * It used to take `UserWithIncludes`, the full row with every relation, which
 * was fine when the detail page loaded everything with `include`. The page now
 * selects explicitly and does not load `addresses`/`payments` at all, so a form
 * that demanded them forced the loader to keep fetching data nothing renders.
 */
interface UserFormProps {
   initialData: {
      name: string | null
      email: string | null
      phone: string | null
      isBanned: boolean
   } | null
}

export const UserForm: React.FC<UserFormProps> = ({ initialData }) => {
   const t = useTranslations('adminUsers')
   const commonT = useTranslations('common')
   const params = useParams()
   const router = useRouter()

   const [loading, setLoading] = useState(false)

   const toastMessage = t('updatedToast')
   const action = commonT('saveChanges')

   /* Projected, not spread: the row carries relations and nullables the form
      never edits, and feeding them to `defaultValues` both widened the type and
      round-tripped fields the PATCH schema ignores. */
   /* A row written before the mobile rule existed can hold «0912». Loading it
      into the field would make every save fail validation on a value the
      operator never touched, with the error under a number that looks fine to
      them. So the field starts empty and a hint says what is stored; leaving it
      empty means PATCH does not send `phone` at all, which keeps the old value
      untouched until someone types a real one. */
   const storedPhone = initialData?.phone ?? ''
   const phoneIsLegacy = storedPhone !== '' && !/^09\d{9}$/.test(storedPhone)

   const defaultValues: UserFormValues = initialData
      ? {
           name: initialData.name ?? '',
           email: initialData.email ?? '',
           phone: phoneIsLegacy ? '' : storedPhone,
           isBanned: initialData.isBanned,
        }
      : {
           name: '---',
           phone: '---',
           email: '---',
           isBanned: false,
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
            error instanceof Error ? error.message : commonT('genericError')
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
                     <FormLabel>{t('colEmail')}</FormLabel>
                     <FormControl>
                        <Input
                           disabled={loading}
                           placeholder={t('colEmail')}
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
                     <FormLabel>{t('colPhone')}</FormLabel>
                     <FormControl>
                        <Input
                           disabled={loading}
                           placeholder={t('colPhone')}
                           {...field}
                        />
                     </FormControl>
                     <FormDescription>
                        {phoneIsLegacy
                           ? t('legacyPhoneHint', { phone: storedPhone })
                           : null}
                     </FormDescription>
                     <FormMessage />
                  </FormItem>
               )}
            />
            <FormField
               control={form.control}
               name="isBanned"
               render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3 rounded-md border p-4">
                     <FormControl>
                        <Checkbox
                           checked={field.value}
                           onCheckedChange={field.onChange}
                        />
                     </FormControl>
                     <div className="space-y-1 leading-none">
                        <FormLabel>{t('banLabel')}</FormLabel>
                        <FormDescription>{t('banDesc')}</FormDescription>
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
