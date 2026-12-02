'use client'

import { Button } from '@/components/admin/ui/button'
import { CircleAlert, RefreshCcw } from 'lucide-react'
import { useRouter } from 'next/navigation'

/**
 * Inline per-section error state. A failed query never blanks the whole
 * dashboard; the admin can retry just this section with a soft refresh.
 */
export const SectionError = ({
   title,
   retryLabel,
}: Readonly<{ title: string; retryLabel: string }>) => {
   const router = useRouter()

   return (
      <div
         role="alert"
         className="flex flex-col items-center justify-center gap-3 py-6 text-center"
      >
         <CircleAlert
            className="h-6 w-6 text-muted-foreground"
            aria-hidden
         />
         <p className="text-sm text-muted-foreground">{title}</p>
         <Button
            variant="outline"
            size="sm"
            onClick={() => {
               router.refresh()
            }}
         >
            <RefreshCcw className="h-4 w-4" aria-hidden />
            {retryLabel}
         </Button>
      </div>
   )
}
