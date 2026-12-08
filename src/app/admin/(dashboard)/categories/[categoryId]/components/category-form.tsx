'use client'

import { AlertModal } from '@/components/admin/modals/alert-modal'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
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
import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import type { Category } from '@/generated/prisma/client'
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes'
import type { CategoryNode } from '@/lib/category-tree'
import { zodResolver } from '@hookform/resolvers/zod'
import { Trash } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { type Resolver, useForm } from 'react-hook-form'
import { toast } from 'react-hot-toast'
import * as z from 'zod'

const NO_PARENT = '__root__'

const formSchema = z.object({
   title: z.string().trim().min(2).max(100),
   description: z.string().max(500).nullable().optional(),
   parentId: z.string().nullable().optional(),
   sortOrder: z.coerce.number().int().min(0).max(100_000).default(0),
   isActive: z.boolean().default(true),
})

type CategoryFormValues = z.infer<typeof formSchema>

interface CategoryFormProps {
   initialData: Category | null
   /** Full tree; used to offer valid parents and hide the subtree being edited. */
   tree?: CategoryNode[]
}

function flattenTree(
   nodes: CategoryNode[],
   depth = 0
): { node: CategoryNode; depth: number }[] {
   return nodes.flatMap((node) => [
      { node, depth },
      ...flattenTree(node.children, depth + 1),
   ])
}

function collectSubtree(nodes: CategoryNode[], id: string): Set<string> {
   const walk = (list: CategoryNode[]): CategoryNode | undefined => {
      for (const item of list) {
         if (item.id === id) return item
         const found = walk(item.children)
         if (found) return found
      }
      return undefined
   }
   const root = walk(nodes)
   const ids = new Set<string>()
   const collect = (node: CategoryNode | undefined) => {
      if (!node) return
      ids.add(node.id)
      for (const child of node.children) collect(child)
   }
   collect(root)
   return ids
}

export const CategoryForm: React.FC<CategoryFormProps> = ({
   initialData,
   tree = [],
}) => {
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
      resolver: zodResolver(
         formSchema
      ) as unknown as Resolver<CategoryFormValues>,
      defaultValues: initialData
         ? {
              title: initialData.title,
              description: initialData.description,
              parentId: initialData.parentId ?? null,
              sortOrder: initialData.sortOrder,
              isActive: initialData.isActive,
           }
         : {
              title: '',
              description: '',
              parentId: null,
              sortOrder: 0,
              isActive: true,
           },
   })
   useUnsavedChangesGuard(form.formState.isDirty && !loading)

   const blocked = initialData
      ? collectSubtree(tree, initialData.id)
      : new Set<string>()
   const parentOptions = flattenTree(tree).filter(
      ({ node }) => !blocked.has(node.id)
   )

   const onSubmit = async (data: CategoryFormValues) => {
      try {
         setLoading(true)
         const payload = {
            ...data,
            parentId: data.parentId ?? null,
         }
         const response = await (initialData
            ? fetch(`/api/admin/categories/${String(params.categoryId)}`, {
                 method: 'PATCH',
                 headers: { 'Content-Type': 'application/json' },
                 body: JSON.stringify(payload),
                 cache: 'no-store',
              })
            : fetch(`/api/admin/categories`, {
                 method: 'POST',
                 headers: { 'Content-Type': 'application/json' },
                 body: JSON.stringify(payload),
                 cache: 'no-store',
              }))
         if (!response.ok) {
            const result = (await response.json().catch(() => null)) as {
               message?: string
            } | null
            if (result?.message === 'CATEGORY_CYCLE') {
               toast.error(t('cycleToast'))
               return
            }
            throw new Error('Category save failed')
         }
         router.refresh()
         router.push('/admin/categories')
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
         router.push('/admin/categories')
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
         <AdminPageHeader
            title={title}
            description={description}
            backHref="/admin/categories"
            backLabel={t('backToList')}
            actions={
               initialData ? (
                  <Button
                     disabled={loading}
                     variant="destructive"
                     size="sm"
                     aria-label={commonT('delete')}
                     onClick={() => {
                        setOpen(true)
                     }}
                  >
                     <Trash className="h-4 w-4" />
                  </Button>
               ) : undefined
            }
         />
         <Form {...form}>
            <form
               onSubmit={(event) => {
                  void form.handleSubmit(onSubmit)(event)
               }}
               className="w-full max-w-3xl space-y-6"
            >
               <div className="grid gap-6 md:grid-cols-2">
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
                     name="parentId"
                     render={({ field }) => (
                        <FormItem>
                           <FormLabel>{t('parentLabel')}</FormLabel>
                           <Select
                              disabled={loading}
                              value={field.value ?? NO_PARENT}
                              onValueChange={(value) => {
                                 field.onChange(
                                    value === NO_PARENT ? null : value
                                 )
                              }}
                           >
                              <FormControl>
                                 <SelectTrigger>
                                    <SelectValue
                                       placeholder={t('parentRoot')}
                                    />
                                 </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                 <SelectItem value={NO_PARENT}>
                                    {t('parentRoot')}
                                 </SelectItem>
                                 {parentOptions.map(({ node, depth }) => (
                                    <SelectItem key={node.id} value={node.id}>
                                       {`${'— '.repeat(depth)}${node.title}`}
                                    </SelectItem>
                                 ))}
                              </SelectContent>
                           </Select>
                           <FormDescription>{t('parentDesc')}</FormDescription>
                           <FormMessage />
                        </FormItem>
                     )}
                  />
                  <FormField
                     control={form.control}
                     name="description"
                     render={({ field }) => (
                        <FormItem className="md:col-span-2">
                           <FormLabel>{t('descriptionLabel')}</FormLabel>
                           <FormControl>
                              <Input
                                 disabled={loading}
                                 placeholder={t('descriptionPlaceholder')}
                                 {...field}
                                 value={field.value ?? ''}
                              />
                           </FormControl>
                           <FormMessage />
                        </FormItem>
                     )}
                  />
                  <FormField
                     control={form.control}
                     name="sortOrder"
                     render={({ field }) => (
                        <FormItem>
                           <FormLabel>{t('sortOrderLabel')}</FormLabel>
                           <FormControl>
                              <Input
                                 type="number"
                                 disabled={loading}
                                 {...field}
                              />
                           </FormControl>
                           <FormDescription>
                              {t('sortOrderDesc')}
                           </FormDescription>
                           <FormMessage />
                        </FormItem>
                     )}
                  />
                  <FormField
                     control={form.control}
                     name="isActive"
                     render={({ field }) => (
                        <FormItem className="flex flex-row items-start gap-3 rounded-md border p-4">
                           <FormControl>
                              <Checkbox
                                 checked={field.value}
                                 onCheckedChange={field.onChange}
                              />
                           </FormControl>
                           <div className="space-y-1 leading-none">
                              <FormLabel>{t('activeLabel')}</FormLabel>
                              <FormDescription>
                                 {t('activeDesc')}
                              </FormDescription>
                           </div>
                        </FormItem>
                     )}
                  />
               </div>
               <Button disabled={loading} type="submit">
                  {action}
               </Button>
            </form>
         </Form>
      </>
   )
}
