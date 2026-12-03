'use client'

import { Button } from '@/components/admin/ui/button'
import {
   Dialog,
   DialogContent,
   DialogDescription,
   DialogFooter,
   DialogHeader,
   DialogTitle,
} from '@/components/admin/ui/dialog'
import { Input } from '@/components/admin/ui/input'
import { Label } from '@/components/admin/ui/label'
import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'
import { useState } from 'react'
import { toast } from 'react-hot-toast'

const categoriesT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminCategories',
})

interface AddCategoryDialogProps {
   isOpen: boolean
   parentId: string | null
   parentTitle: string | null
   onOpenChange: (open: boolean) => void
   onSaved: () => void
}

/** Create a root or child category without leaving the tree. */
export function AddCategoryDialog({
   isOpen,
   parentId,
   parentTitle,
   onOpenChange,
   onSaved,
}: Readonly<AddCategoryDialogProps>) {
   const [title, setTitle] = useState('')
   const [saving, setSaving] = useState(false)

   const reset = () => {
      setTitle('')
   }

   const onSave = async () => {
      const trimmed = title.trim()
      if (trimmed.length < 2) {
         toast.error(categoriesT('titleTooShortToast'))
         return
      }
      try {
         setSaving(true)
         const response = await fetch('/api/admin/categories', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               title: trimmed,
               ...(parentId ? { parentId } : {}),
            }),
         })
         if (!response.ok) {
            if (response.status === 409) {
               toast.error(categoriesT('duplicateToast'))
               return
            }
            throw new Error('POST failed')
         }
         toast.success(
            parentId
               ? categoriesT('childCreatedToast')
               : categoriesT('createdToast')
         )
         reset()
         onOpenChange(false)
         onSaved()
      } catch {
         toast.error(categoriesT('saveFailedToast'))
      } finally {
         setSaving(false)
      }
   }

   return (
      <Dialog
         open={isOpen}
         onOpenChange={(open) => {
            onOpenChange(open)
            /* v8 ignore next -- radix only emits close events for a controlled dialog */
            if (!open) reset()
         }}
      >
         <DialogContent className="max-w-md">
            <DialogHeader>
               <DialogTitle>
                  {parentId
                     ? categoriesT('addChildTitle', { parent: parentTitle ?? '' })
                     : categoriesT('addRootTitle')}
               </DialogTitle>
               <DialogDescription>{categoriesT('addCategoryDesc')}</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
               <Label htmlFor="new-category-title">{categoriesT('titleLabel')}</Label>
               <Input
                  id="new-category-title"
                  value={title}
                  disabled={saving}
                  onChange={(event) => {
                     setTitle(event.target.value)
                  }}
                  onKeyDown={(event) => {
                     if (event.key === 'Enter') {
                        event.preventDefault()
                        void onSave()
                     }
                  }}
               />
            </div>
            <DialogFooter className="gap-2">
               <Button
                  type="button"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                     onOpenChange(false)
                  }}
               >
                  {categoriesT('cancel')}
               </Button>
               <Button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                     void onSave()
                  }}
               >
                  {saving ? categoriesT('saving') : categoriesT('create')}
               </Button>
            </DialogFooter>
         </DialogContent>
      </Dialog>
   )
}
