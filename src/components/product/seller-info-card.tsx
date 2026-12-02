import { cn } from '@/lib/utils'
import {
   BadgeCheckIcon,
   RotateCcwIcon,
   ShieldCheckIcon,
   TruckIcon,
} from 'lucide-react'

/**
 * The single seller (this store) as buyers see it on the PDP: identity +
 * fulfilment promises. Every promise lists is one the store actually makes,
 * so it stays static copy rather than fake per-seller data.
 */
export function SellerInfoCard({
   sellerName,
   yearsActive,
   promises,
   sellerLabel,
   className,
}: Readonly<{
   sellerName: string
   yearsActive?: number
   promises: string[]
   sellerLabel: string
   className?: string
}>) {
   const faDigits = new Intl.NumberFormat('fa-IR', { useGrouping: false })
   const icons = [ShieldCheckIcon, RotateCcwIcon, TruckIcon, BadgeCheckIcon]

   return (
      <section
         aria-label={sellerLabel}
         className={cn(
            'rounded-2xl border border-border bg-card p-4',
            className
         )}
      >
         <div className="flex items-center gap-3 border-b border-border pb-3">
            <span
               aria-hidden="true"
               className="flex h-11 w-11 items-center justify-center rounded-xl bg-digikala-soft text-lg font-black text-digikala"
            >
               {sellerName.trim().slice(0, 1) || 'س'}
            </span>
            <span className="min-w-0">
               <span className="block text-[11px] text-muted-foreground">
                  فروشنده
               </span>
               <span className="block truncate text-sm font-bold text-foreground">
                  {sellerName}
               </span>
            </span>
            {yearsActive && yearsActive > 0 ? (
               <span className="ms-auto rounded-md bg-secondary px-2 py-1 text-[10px] font-medium text-muted-foreground">
                  {faDigits.format(yearsActive)} سال سابقه
               </span>
            ) : null}
         </div>
         <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {promises.slice(0, icons.length).map((promise, index) => {
               const Icon = icons[index]
               return (
                  <li
                     key={promise}
                     className="flex items-center gap-1.5 text-[11px] leading-5 text-foreground"
                  >
                     <Icon
                        className="h-4 w-4 shrink-0 text-success"
                        aria-hidden="true"
                     />
                     {promise}
                  </li>
               )
            })}
         </ul>
      </section>
   )
}
