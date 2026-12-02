import { cn } from '@/lib/utils'
import { getPriceBreakdown } from '@/lib/price'

const toman = new Intl.NumberFormat('fa-IR')

/**
 * Price display: struck-through shelf price + bold final price, or only the
 * final price when there is no discount. Both variant sizes used on cards and
 * the PDP buy box.
 */
export function PriceTag({
   price,
   discount = 0,
   size = 'md',
   className,
}: Readonly<{
   /** Integer Toman, shelf price before discount. */
   price: number
   /** Integer Toman, absolute discount (defaults to none). */
   discount?: number
   size?: 'sm' | 'md' | 'lg'
   className?: string
}>) {
   const breakdown = getPriceBreakdown(price, discount)
   const hasDiscount = breakdown.discount > 0

   const sizeClasses = {
      sm: { old: 'text-[11px]', final: 'text-sm' },
      md: { old: 'text-xs', final: 'text-base md:text-lg' },
      lg: { old: 'text-sm', final: 'text-xl md:text-3xl' },
   }[size]

   return (
      <span className={cn('inline-flex flex-col items-end gap-0.5', className)}>
         {hasDiscount ? (
            <span
               className={cn(
                  'tabular-nums text-muted-foreground line-through decoration-1',
                  sizeClasses.old
               )}
            >
               {toman.format(breakdown.price)}
            </span>
         ) : null}
         <span
            className={cn(
               'font-extrabold tabular-nums leading-none text-foreground',
               sizeClasses.final
            )}
         >
            {toman.format(breakdown.finalPrice)}
            <span className="ms-1 text-[0.6em] font-medium text-muted-foreground">
               تومان
            </span>
         </span>
      </span>
   )
}
