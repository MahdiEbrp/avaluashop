'use client'

import { cn } from '@/lib/utils'
import {
   Dialog,
   DialogContent,
   DialogDescription,
   DialogTitle,
} from '@/components/ui/dialog'

/**
 * Focused dialog primitive for the Digikala shell (address picker, lightbox).
 * Radix handles the focus trap, Escape and scroll-lock; this component adds
 * sizing and the title/description row.
 */
export function Modal({
   isOpen,
   onClose,
   title,
   description,
   children,
   size = 'md',
   hideChrome = false,
   className,
}: Readonly<{
   isOpen: boolean
   onClose: () => void
   title: string
   description?: string
   children?: React.ReactNode
   /** `fullscreen` is used by the image lightbox. */
   size?: 'md' | 'lg' | 'fullscreen'
   /** Removes padding and the title row for edge-to-edge content (lightbox);
      the title stays in the accessibility tree. */
   hideChrome?: boolean
   className?: string
}>) {
   return (
      <Dialog
         open={isOpen}
         onOpenChange={(open) => {
            /* v8 ignore next -- Radix only ever requests close here (no Trigger is rendered) */
            if (!open) onClose()
         }}
      >
         <DialogContent
            variant={size === 'fullscreen' ? 'lightbox' : 'default'}
            className={cn(
               size === 'md' && 'sm:max-w-md',
               size === 'lg' && 'sm:max-w-2xl',
               hideChrome && 'gap-0 p-0',
               className
            )}
         >
            {hideChrome ? (
               <DialogTitle className="sr-only">{title}</DialogTitle>
            ) : (
               <div className="mb-1">
                  <DialogTitle variant="compact">{title}</DialogTitle>
                  {description ? (
                     <DialogDescription variant="compact" className="mt-1">
                        {description}
                     </DialogDescription>
                  ) : null}
               </div>
            )}
            {children}
         </DialogContent>
      </Dialog>
   )
}
