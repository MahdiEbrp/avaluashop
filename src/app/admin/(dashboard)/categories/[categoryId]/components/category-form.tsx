'use client'

import { AlertModal } from '@/components/admin/modals/alert-modal'
import { Button } from '@/components/admin/ui/button'
import {
   Form,
   FormControl,
   FormField,
   FormItem,
   FormLabel,
   FormMessage,
} from '@/components/admin/ui/form'
import { Heading } from '@/components/admin/ui/heading'
import { Input } from '@/components/admin/ui/input'
import { Separator } from '@/components/admin/ui/separator'
import type { Category } from '@/generated/prisma/client'
import { zodResolver } from '@hookform/resolvers/zod'
import { Trash } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'react-hot-toast'
import * as z from 'zod'

const formSchema = z.object({
   title: z.string().min(2),
   description: z.string().max(500).nullable().optional(),
})

type CategoryFormValues = z.infer<typeof formSchema>

interface CategoryFormProps {
   initialData: Category | null
}

export const CategoryForm: React.FC<CategoryFormProps> = ({ initialData }) => {
   const t = useTranslations('adminCategories')
   const commonT = useTranslations('common')
   const params = useParams()
   const router = useRouter()

   const [open, setOpen] = useState(false)
   const [loading, setLoading] = useState(false)

   const title = initialData ? t('editTitle') : t('createTitle')
   const description = initialData ? t('editDesc') : t('createDesc')
   const toastMessage = initialData ? t('updatedToast') : t('createdToast')
   const action = initialData ? commonT('saveChanges') : t('createTitle')

   const form = useForm<CategoryFormValues>({
      resolver: zodResolver(formSchema),
      defaultValues: initialData || {
         title: '',
         description: '',
      },
   })

   const onSubmit = async (data: CategoryFormValues) => {
      try {
         setLoading(true)
         const response = await (initialData
            ? fetch(`/api/admin/categories/${String(params.categoryId)}`, {
                 method: 'PATCH',
                 headers: { 'Content-Type': 'application/json' },
                 body: JSON.stringify(data),
                 cache: 'no-store',
              })
            : fetch(`/api/admin/categories`, {
                 method: 'POST',
                 headers: { 'Content-Type': 'application/json' },
                 body: JSON.stringify(data),
                 cache: 'no-store',
              }))
         if (!response.ok) throw new Error('Category save failed')
         router.refresh()
         router.push(`/admin/categories`)
         toast.success(toastMessage)
      } catch {
         toast.error(commonT('genericError'))
      } finally {
         setLoading(false)
      }
   }

   const onDelete = async () => {
      try {
         setLoading(true)

         const response = await fetch(
            `/api/admin/categories/${String(params.categoryId)}`,
            {
               method: 'DELETE',
               cache: 'no-store',
            }
         )
         if (!response.ok) throw new Error('Category delete failed')

         router.refresh()
         router.push(`/admin/categories`)
         toast.success(t('deletedToast'))
      } catch {
         toast.error(t('deleteBlockedToast'))
      } finally {
         setLoading(false)
         setOpen(false)
      }
   }

   return (
      <>
         <AlertModal
            isOpen={open}
            onClose={() => {
               setOpen(false)
            }}
            onConfirm={() => {
               void onDelete()
            }}
            loading={loading}
         />
         <div className="flex items-center justify-between">
            <Heading title={title} description={description} />
            {initialData && (
               <Button
                  disabled={loading}
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                     setOpen(true)
                  }}
               >
                  <Trash className="h-4" />
               </Button>
            )}
         </div>
         <Separator />
         <Form {...form}>
            <form
               onSubmit={(event) => {
                  void form.handleSubmit(onSubmit)(event)
               }}
               className="space-y-8 w-full"
            >
               <div className="md:grid md:grid-cols-3 gap-8">
                  <FormField
                     control={form.control}
                     name="title"
                     render={({ field }) => (
                        <FormItem>
                           <FormLabel>{t('nameLabel')}</FormLabel>
                           <FormControl>
                              <Input
                                 disabled={loading}
                                 placeholder={t('nameLabel')}
                                 {...field}
                              />
                           </FormControl>
                           <FormMessage />
                        </FormItem>
                     )}
                  />
                  <FormField
                     control={form.control}
                     name="description"
                     render={({ field }) => (
                        <FormItem>
                           <FormLabel>{t('descriptionLabel')}</FormLabel>
                           <FormControl>
                              <Input
                                 disabled={loading}
                                 placeholder={t('descriptionPlaceholder')}
                                 {...field}
                                 /* the schema allows null; the input does not */
                                 value={field.value ?? ''}
                              />
                           </FormControl>
                           <FormMessage />
                        </FormItem>
                     )}
                  />
               </div>
               <Button disabled={loading} className="ml-auto" type="submit">
                  {action}
               </Button>
            </form>
         </Form>
      </>
   )
}
