'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { Modal } from '@/components/admin/ui/modal'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

interface QuickCreateModalProps {
   title: string
   description: string
   isOpen: boolean
   onClose: () => void
   /** Resolves `true` when the entity was created (or found) — the modal
       then closes and resets; `false` keeps it open for a retry. */
   onSubmit: (title: string) => Promise<boolean>
}

/**
 * The wizard's "not in the list? create it" dialog — a single title field
 * plus the POST the caller wires up. Find-or-create semantics live in the
 * API routes; this component only owns the input, the pending state and
 * the close-on-success dance.
 */
export function QuickCreateModal({
   title,
   description,
   isOpen,
   onClose,
   onSubmit,
}: Readonly<QuickCreateModalProps>) {
   const t = useTranslations('adminProducts')
   const commonT = useTranslations('common')
   const [value, setValue] = useState('')
   const [submitting, setSubmitting] = useState(false)

   /* Every exit path (cancel, X, success) clears the input, so reopening
      the dialog never shows the previous attempt. */
   const handleClose = () => {
      setValue('')
      onClose()
   }

   const handleSubmit = async () => {
      const trimmed = value.trim()
      if (!trimmed || submitting) return
      setSubmitting(true)
      try {
         const created = await onSubmit(trimmed)
         if (created) handleClose()
      } finally {
         setSubmitting(false)
      }
   }

   return (
      <Modal
         title={title}
         description={description}
         isOpen={isOpen}
         onClose={handleClose}
      >
         <div className="space-y-4">
            <div className="space-y-1.5">
               <label className="text-sm font-medium" htmlFor="quick-create-title">
                  {t('quickCreateTitleLabel')}
               </label>
               <Input
                  id="quick-create-title"
                  value={value}
                  disabled={submitting}
                  placeholder={t('quickCreateTitlePlaceholder')}
                  onChange={(event) => {
                     setValue(event.target.value)
                  }}
                  onKeyDown={(event) => {
                     if (event.key === 'Enter') {
                        event.preventDefault()
                        void handleSubmit()
                     }
                  }}
               />
            </div>
            <div className="flex justify-end gap-2">
               <Button
                  type="button"
                  variant="ghost"
                  disabled={submitting}
                  onClick={handleClose}
               >
                  {commonT('cancel')}
               </Button>
               <Button
                  type="button"
                  disabled={submitting || value.trim().length === 0}
                  onClick={() => {
                     void handleSubmit()
                  }}
               >
                  {commonT('create')}
               </Button>
            </div>
         </div>
      </Modal>
   )
}