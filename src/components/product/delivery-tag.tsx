import { cn } from '@/lib/utils'
import { TruckIcon, ZapIcon } from 'lucide-react'

/**
 * Delivery promise chip shown on cards and the PDP. The store fulfils express
 * orders itself, so «ارسال سریع» is honest — it is not a promise about a
 * third-party courier.
 */
export function DeliveryTag({
   isFastDelivery = false,
   className,
   variant = 'tag',
}: Readonly<{
   isFastDelivery?: boolean
   className?: string
   /** `tag` = compact pill for cards; `row` = icon + text line for the PDP. */
   variant?: 'tag' | 'row'
}>) {
   if (variant === 'row') {
      return (
         <span
            className={cn(
               'inline-flex items-center gap-1.5 text-xs text-foreground',
               className
            )}
         >
            <ZapIcon
               aria-hidden="true"
               className={cn(
                  'h-4 w-4',
                  isFastDelivery ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground'
               )}
            />
            {isFastDelivery ? 'ارسال سریع — تحویل در کوتاه‌ترین زمان ممکن' : 'ارسال عادی — تحویل در چند روز کاری'}
         </span>
      )
   }

   if (!isFastDelivery) return null

   return (
      <span
         className={cn(
            'inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold leading-4 text-amber-700 ring-1 ring-inset ring-amber-200',
            className
         )}
      >
         <TruckIcon className="h-3 w-3" aria-hidden="true" />
         ارسال سریع
      </span>
   )
}
