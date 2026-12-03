'use client'

import { AlertModal } from '@/components/admin/modals/alert-modal'
import { Button } from '@/components/admin/ui/button'
import {
   Dialog,
   DialogContent,
   DialogDescription,
   DialogHeader,
   DialogTitle,
} from '@/components/admin/ui/dialog'
import { Form } from '@/components/admin/ui/form'
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes'
import type { BannerCategoryOption } from './banner-form-fields'
import { BannerFormFields } from './banner-form-fields'
import {
   type BannerFormValues,
   bannerFormSchema,
} from './banner-form-schema'
import type { BannerWithIncludes } from '@/types/prisma'
import { zodResolver } from '@hookform/resolvers/zod'
import { Trash } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { type Resolver, useForm } from 'react-hook-form'
import { toast } from 'react-hot-toast'

interface BannerFormProps {
   initialData: BannerWithIncludes | null
   categories?: BannerCategoryOption[]
   /** When true, renders inline (page) instead of inside the dialog. */
   inline?: boolean
   /** Dialog mode: controls visibility. Ignored when `inline`. */
   open?: boolean
   onOpenChange?: (open: boolean) => void
   onSaved?: () => void
   onDeleted?: () => void
}

export const BannerForm: React.FC<BannerFormProps> = ({
   initialData,
   categories = [],
   inline = true,
   open,
   onOpenChange,
   onSaved,
   onDeleted,
}) => {
   const t = useTranslations('adminBanners')
   const commonT = useTranslations('common')
   const router = useRouter()

   const [confirmDelete, setConfirmDelete] = useState(false)
   const [loading, setLoading] = useState(false)

   const isDialog = !inline
   const dialogOpen = isDialog ? (open ?? false) : true
   const closeDialog = () => {
      onOpenChange?.(false)
   }

   const title = initialData ? t('editTitle') : t('createTitle')
   const description = initialData ? t('editDesc') : t('createDesc')
   const toastMessage = initialData ? t('updatedToast') : t('createdToast')

   const form = useForm<BannerFormValues>({
      resolver: zodResolver(bannerFormSchema) as unknown as Resolver<BannerFormValues>,
      defaultValues: {
         label: initialData?.label ?? '',
         image: initialData?.image ?? '',
         mobileImage: initialData?.mobileImage ?? null,
         linkUrl: initialData?.linkUrl ?? null,
         isActive: initialData?.isActive ?? true,
         sortOrder: initialData?.sortOrder ?? 0,
         categoryIds: (initialData?.categories ?? []).map((category) => category.id),
      },
   })
   useUnsavedChangesGuard(form.formState.isDirty && !loading && dialogOpen)

   /* Re-seed the dialog form each time it opens for a different banner. */
   useEffect(() => {
      if (!dialogOpen) return
      form.reset({
         label: initialData?.label ?? '',
         image: initialData?.image ?? '',
         mobileImage: initialData?.mobileImage ?? null,
         linkUrl: initialData?.linkUrl ?? null,
         isActive: initialData?.isActive ?? true,
         sortOrder: initialData?.sortOrder ?? 0,
         categoryIds: (initialData?.categories ?? []).map((category) => category.id),
      })
      /* eslint-disable-next-line react-hooks/exhaustive-deps -- form.reset keeps a stable identity; re-seed only when the open target changes */
   }, [dialogOpen, initialData])

   const submit = async (data: BannerFormValues) => {
      try {
         setLoading(true)
         const payload = {
            label: data.label.trim(),
            image: data.image,
            mobileImage: data.mobileImage || null,
            linkUrl: data.linkUrl?.trim() ? data.linkUrl.trim() : null,
            isActive: data.isActive,
            sortOrder: data.sortOrder,
            categoryIds: data.categoryIds,
         }
         const response = await (initialData
            ? fetch(`/api/admin/banners/${initialData.id}`, {
                 method: 'PATCH',
                 headers: { 'content-type': 'application/json' },
                 body: JSON.stringify(payload),
                 cache: 'no-store',
              })
            : fetch('/api/admin/banners', {
                 method: 'POST',
                 headers: { 'content-type': 'application/json' },
                 body: JSON.stringify(payload),
                 cache: 'no-store',
              }))
         if (!response.ok) {
            throw new Error(`Banner save failed with ${response.status}`)
         }
         toast.success(toastMessage)
         onSaved?.()
         if (isDialog) {
            closeDialog()
            return
         }
         router.refresh()
         router.push('/admin/banners')
      } catch {
         toast.error(t('saveFailedToast'))
      } finally {
         setLoading(false)
      }
   }

   const onDelete = async () => {
      /* v8 ignore next -- the delete control only renders for existing banners; the guard is defensive */
      if (!initialData) return
      try {
         setLoading(true)
         const response = await fetch(`/api/admin/banners/${initialData.id}`, {
            method: 'DELETE',
            cache: 'no-store',
         })
         if (!response.ok) {
            throw new Error(`Banner delete failed with ${response.status}`)
         }
         toast.success(t('deletedToast'))
         onDeleted?.()
         if (isDialog) {
            closeDialog()
            return
         }
         router.refresh()
         router.push('/admin/banners')
      } catch {
         toast.error(t('deleteFailedToast'))
      } finally {
         setLoading(false)
         setConfirmDelete(false)
      }
   }

   let submitLabel = t('createTitle')
   if (initialData) submitLabel = commonT('saveChanges')
   if (loading) submitLabel = commonT('saving')

   const body = (
      <>
         <AlertModal
            isOpen={confirmDelete}
            onClose={() => {
               setConfirmDelete(false)
            }}
            onConfirm={() => {
               void onDelete()
            }}
            loading={loading}
         />
         <div className="flex items-center justify-between gap-2">
            {isDialog ? null : (
               <div>
                  <h2 className="text-base font-bold">{title}</h2>
                  <p className="text-xs text-muted-foreground">{description}</p>
               </div>
            )}
            {initialData ? (
               <Button
                  disabled={loading}
                  variant="destructive"
                  size="sm"
                  aria-label={commonT('delete')}
                  onClick={() => {
                     setConfirmDelete(true)
                  }}
               >
                  <Trash className="h-4 w-4" />
               </Button>
            ) : null}
         </div>
         <Form {...form}>
            <form
               onSubmit={(event) => {
                  event.preventDefault()
                  void form.handleSubmit(submit)(event)
               }}
               className="space-y-6"
            >
               <BannerFormFields form={form} categories={categories} disabled={loading} />
               <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                  {isDialog ? (
                     <Button type="button" variant="ghost" disabled={loading} onClick={closeDialog}>
                        {commonT('cancel')}
                     </Button>
                  ) : null}
                  <Button disabled={loading} type="submit">
                     {submitLabel}
                  </Button>
               </div>
            </form>
         </Form>
      </>
   )

   if (!isDialog) {
      return <div className="space-y-4">{body}</div>
   }

   return (
      <Dialog
         open={dialogOpen}
         onOpenChange={(openState) => {
            onOpenChange?.(openState)
         }}
      >
         <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
            <DialogHeader>
               <DialogTitle>{title}</DialogTitle>
               <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            {body}
         </DialogContent>
      </Dialog>
   )
}
