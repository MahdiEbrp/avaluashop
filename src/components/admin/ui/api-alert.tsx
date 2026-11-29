import {
   Alert,
   AlertDescription,
   AlertTitle,
} from '@/components/admin/ui/alert'
import { Badge, BadgeProps } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import messages from '@/message/fa.json'
import { Copy, Server } from 'lucide-react'
import { createTranslator, useTranslations } from 'next-intl'
import { toast } from 'react-hot-toast'

interface ApiAlertProps {
   title: string
   description: string
   variant: 'public' | 'admin'
}

const adminUiT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminUi',
})

const variantMap: Record<ApiAlertProps['variant'], BadgeProps['variant']> = {
   public: 'secondary',
   admin: 'destructive',
}

function onCopy(description: string) {
   void navigator.clipboard.writeText(description)
   toast.success(adminUiT('apiRouteCopied'))
}

export const ApiAlert: React.FC<ApiAlertProps> = ({
   title,
   description,
   variant = 'public',
}) => {
   const t = useTranslations('adminUi')

   return (
      <Alert>
         <Server className="h-4" />
         <AlertTitle className="flex items-center gap-x-2">
            {title}
            <Badge variant={variantMap[variant]}>{t(variant)}</Badge>
         </AlertTitle>
         <AlertDescription className="mt-4 flex items-center justify-between">
            <code className="relative rounded bg-muted px-1 py-1 font-mono text-sm font-semibold">
               {description}
            </code>
            <Button
               variant="outline"
               size="sm"
               onClick={() => {
                  onCopy(description)
               }}
            >
               <Copy className="h-4" />
            </Button>
         </AlertDescription>
      </Alert>
   )
}
