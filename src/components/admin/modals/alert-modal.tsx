'use client'

import { Button } from '@/components/admin/ui/button'
import { Modal } from '@/components/admin/ui/modal'
import { useIsClient } from '@/hooks/use-is-client'
import { useTranslations } from 'next-intl'

interface AlertModalProps {
   isOpen: boolean
   onClose: () => void
   onConfirm: () => void
   loading: boolean
}

export const AlertModal: React.FC<AlertModalProps> = ({
   isOpen,
   onClose,
   onConfirm,
   loading,
}) => {
   const t = useTranslations('common')
   const isMounted = useIsClient()

   if (!isMounted) {
      return null
   }

   return (
      <Modal
         title={t('alertTitle')}
         description={t('alertDescription')}
         isOpen={isOpen}
         onClose={onClose}
      >
         <div className="pt-6 gap-2 flex items-center justify-end w-full">
            <Button disabled={loading} variant="outline" onClick={onClose}>
               {t('cancel')}
            </Button>
            <Button
               disabled={loading}
               variant="destructive"
               onClick={onConfirm}
            >
               {t('confirmContinue')}
            </Button>
         </div>
      </Modal>
   )
}
