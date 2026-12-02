import { cn } from '@/lib/utils'
import config from '@/config/site'
import { ShoppingBagIcon } from 'lucide-react'
import Link from 'next/link'

/**
 * The آوالونا شاپ wordmark: bag glyph + logotype. No raster asset exists, so
 * the mark is pure inline SVG/CSS and scales losslessly.
 */
export function Logo({
   className,
   showText = true,
}: Readonly<{
   className?: string
   showText?: boolean
}>) {
   return (
      <Link
         href="/"
         aria-label={config.name}
         className={cn(
            'inline-flex shrink-0 items-center gap-2 outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg',
            className
         )}
      >
         <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-digikala text-white md:h-10 md:w-10"
         >
            <ShoppingBagIcon className="h-5 w-5 md:h-6 md:w-6" strokeWidth={2.2} />
         </span>
         {showText ? (
            <span className="flex flex-col leading-none">
               <span className="text-lg font-black tracking-tight text-foreground md:text-2xl">
                  {config.name}
               </span>
               <span className="mt-1 text-[9px] font-medium text-muted-foreground md:text-[10px]">
                  خرید آنلاین اکسسوری
               </span>
            </span>
         ) : null}
      </Link>
   )
}
