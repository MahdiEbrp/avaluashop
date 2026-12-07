'use client'

import {
   Dialog,
   DialogContent,
   DialogDescription,
   DialogFooter,
   DialogHeader,
   DialogTitle,
} from '@/components/admin/ui/dialog'
import { Button } from '@/components/admin/ui/button'
import { useTranslations } from 'next-intl'
import * as React from 'react'

interface ConfirmDialogProps {
   open: boolean
   onOpenChange: (open: boolean) => void
   title: string
   description: string
   /**
    * The verb on the red button. It must name the action — "حذف روش ارسال",
    * not "تأیید" — because the whole point of this dialog is that the user can
    * read what they are about to do without re-reading the page behind it.
    */
   confirmLabel: string
   cancelLabel?: string
   onConfirm: () => void
   loading?: boolean
   /** `danger` for anything destructive; `default` for a soft confirm (logout). */
   tone?: 'danger' | 'default'
}

/**
 * One confirmation dialog for the whole admin.
 *
 * It replaces `confirm()`, which is unstyled, untranslatable, blocks the main
 * thread and cannot be reached by the app's focus ring. A native confirm also
 * cannot say *what* is being deleted, which is exactly what the user needs to
 * know.
 */
export function ConfirmDialog({
   open,
   onOpenChange,
   title,
   description,
   confirmLabel,
   cancelLabel,
   onConfirm,
   loading = false,
   tone = 'danger',
}: Readonly<ConfirmDialogProps>) {
   const t = useTranslations('common')

   return (
      <Dialog open={open} onOpenChange={onOpenChange}>
         <DialogContent className="max-w-md">
            <DialogHeader>
               <DialogTitle>{title}</DialogTitle>
               <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
               <Button
                  variant="outline"
                  onClick={() => {
                     onOpenChange(false)
                  }}
                  disabled={loading}
               >
                  {cancelLabel ?? t('cancel')}
               </Button>
               <Button
                  variant={tone === 'danger' ? 'destructive' : 'default'}
                  onClick={onConfirm}
                  loading={loading}
                  loadingLabel={confirmLabel}
               >
                  {confirmLabel}
               </Button>
            </DialogFooter>
         </DialogContent>
      </Dialog>
   )
}
