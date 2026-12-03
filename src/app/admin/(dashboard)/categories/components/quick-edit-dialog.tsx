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

export interface QuickEditTarget {
   id: string
   title: string
   description: string | null
   parentId: string | null
}

interface QuickEditDialogProps {
   target: QuickEditTarget | null
   onOpenChange: (open: boolean) => void
   onSaved: () => void
}

/** Inline rename / re-parent dialog used from the tree and the child form. */
export function QuickEditDialog({
   target,
   onOpenChange,
   onSaved,
}: Readonly<QuickEditDialogProps>) {
   const open = target !== null
   const [title, setTitle] = useState(target?.title ?? '')
   const [description, setDescription] = useState(target?.description ?? '')
   const [saving, setSaving] = useState(false)
   const [loadedFor, setLoadedFor] = useState<string | null>(null)

   /* Re-seed the controlled fields when a different node is opened. */
   if (open && target && target.id !== loadedFor) {
      setTitle(target.title)
      setDescription(target.description ?? '')
      setLoadedFor(target.id)
   }

   const onSave = async () => {
      /* v8 ignore next -- the dialog only renders its controls while a target is open */
      if (!target) return
      const trimmed = title.trim()
      if (trimmed.length < 2) {
         toast.error(categoriesT('titleTooShortToast'))
         return
      }
      try {
         setSaving(true)
         const response = await fetch(`/api/admin/categories/${target.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               title: trimmed,
               description: description.trim() || null,
            }),
         })
         if (!response.ok) {
            if (response.status === 409) {
               toast.error(categoriesT('duplicateToast'))
               return
            }
            throw new Error('PATCH failed')
         }
         toast.success(categoriesT('savedToast'))
         onOpenChange(false)
         onSaved()
      } catch {
         toast.error(categoriesT('saveFailedToast'))
      } finally {
         setSaving(false)
      }
   }

   return (
      <Dialog open={open} onOpenChange={onOpenChange}>
         <DialogContent className="max-w-md">
            <DialogHeader>
               <DialogTitle>{categoriesT('quickEditTitle')}</DialogTitle>
               <DialogDescription>{categoriesT('quickEditDesc')}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
               <div className="space-y-1.5">
                  <Label htmlFor="quick-title">{categoriesT('titleLabel')}</Label>
                  <Input
                     id="quick-title"
                     value={title}
                     disabled={saving}
                     onChange={(event) => {
                        setTitle(event.target.value)
                     }}
                  />
               </div>
               <div className="space-y-1.5">
                  <Label htmlFor="quick-description">
                     {categoriesT('descriptionLabel')}
                  </Label>
                  <Input
                     id="quick-description"
                     value={description}
                     disabled={saving}
                     onChange={(event) => {
                        setDescription(event.target.value)
                     }}
                  />
               </div>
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
                  {saving ? categoriesT('saving') : categoriesT('saveChanges')}
               </Button>
            </DialogFooter>
         </DialogContent>
      </Dialog>
   )
}
