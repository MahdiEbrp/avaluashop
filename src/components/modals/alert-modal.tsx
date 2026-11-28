'use client'

import { Modal } from '@/components/native/modal'
import { Button } from '@/components/ui/button'
import { useIsClient } from '@/hooks/use-is-client'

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
   const isMounted = useIsClient()

   if (!isMounted) {
      return null
   }

   return (
      <Modal
         title="آیا مطمئن هستید؟"
         description="این عملیات قابل بازگشت نیست."
         isOpen={isOpen}
         onClose={onClose}
      >
         <div className="pt-6 gap-2 flex items-center justify-end w-full">
            <Button disabled={loading} variant="outline" onClick={onClose}>
               انصراف
            </Button>
            <Button
               disabled={loading}
               variant="destructive"
               onClick={onConfirm}
            >
               تأیید و ادامه
            </Button>
         </div>
      </Modal>
   )
}
