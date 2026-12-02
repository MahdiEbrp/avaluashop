import { cn } from '@/lib/utils'
import { PackageIcon, TagIcon, TruckIcon, ZapIcon } from 'lucide-react'

const iconFor = (key: string) => {
   switch (key) {
      case 'brand': {
         return <TagIcon className="h-4 w-4 text-digikala" aria-hidden="true" />
      }
      case 'availability': {
         return <PackageIcon className="h-4 w-4 text-digikala" aria-hidden="true" />
      }
      case 'delivery': {
         return <ZapIcon className="h-4 w-4 text-digikala" aria-hidden="true" />
      }
      default: {
         return <TruckIcon className="h-4 w-4 text-digikala" aria-hidden="true" />
      }
   }
}

/**
 * The 2-column "why buy this" spec grid on the PDP. Cells are data-driven —
 * the page passes only facts that are true for the product.
 */
export function KeySpecsSummary({
   specs,
   className,
}: Readonly<{
   specs: { key: string; label: string; value: string }[]
   className?: string
}>) {
   if (specs.length === 0) return null

   return (
      <dl
         className={cn(
            'grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border',
            className
         )}
      >
         {specs.map((spec) => (
            <div
               key={spec.key}
               className="flex items-center gap-2 bg-secondary/60 p-3"
            >
               <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card">
                  {iconFor(spec.key)}
               </span>
               <span className="min-w-0">
                  <dt className="text-3xs text-muted-foreground">
                     {spec.label}
                  </dt>
                  <dd className="truncate text-xs font-semibold text-foreground">
                     {spec.value}
                  </dd>
               </span>
            </div>
         ))}
      </dl>
   )
}
