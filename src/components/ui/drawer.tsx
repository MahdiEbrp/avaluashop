'use client'

import { cn } from '@/lib/utils'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { XIcon } from 'lucide-react'

/**
 * Edge sheet for mobile-first flows (category drawer). Anchored to the
 * physical right edge (where the Digikala hamburger lives in RTL) or to the
 * bottom for bottom-sheets. Radix provides the focus trap and Escape.
 */
export function Drawer({
   isOpen,
   onClose,
   title,
   children,
   side = 'right',
   className,
   closeLabel = 'بستن',
}: Readonly<{
   isOpen: boolean
   onClose: () => void
   /** Visible heading; also names the dialog for screen readers. */
   title: string
   children?: React.ReactNode
   side?: 'right' | 'bottom'
   className?: string
   closeLabel?: string
}>) {
   const isRight = side === 'right'

   return (
      <DialogPrimitive.Root
         open={isOpen}
         onOpenChange={(open) => {
            /* v8 ignore next -- Radix only ever requests close here (no Trigger is rendered) */
            if (!open) onClose()
         }}
      >
         <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
            <DialogPrimitive.Content
               className={cn(
                  'fixed z-50 flex flex-col border-border bg-background shadow-xl outline-none',
                  isRight &&
                     'inset-y-0 right-0 h-svh w-[86vw] max-w-96 border-e transition-transform duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right',
                  !isRight &&
                     'inset-x-0 bottom-0 max-h-[85svh] rounded-t-2xl border-t transition-transform duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom',
                  className
               )}
            >
               <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                  <DialogPrimitive.Title className="text-base font-bold text-foreground">
                     {title}
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Close
                     aria-label={closeLabel}
                     className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  >
                     <XIcon className="h-5 w-5" aria-hidden="true" />
                  </DialogPrimitive.Close>
               </div>
               <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
            </DialogPrimitive.Content>
         </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
   )
}
