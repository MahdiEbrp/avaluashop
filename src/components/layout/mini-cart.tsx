import { cn } from '@/lib/utils'
import type { MiniCartData } from '@/types/cart'
import { ArrowLeftIcon, ShoppingBasketIcon, TruckIcon } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'

const toman = new Intl.NumberFormat('fa-IR')

const faCount = new Intl.NumberFormat('fa-IR')

/**
 * The hover popover behind the desktop cart button: up to three lines, the
 * payable subtotal and the two CTAs. Purely presentational — data comes from
 * `buildMiniCart` in the button's parent.
 */
export function MiniCart({
   data,
   freeShippingNote,
   viewCartLabel,
   checkoutLabel,
   emptyLabel,
   className,
}: Readonly<{
   data: MiniCartData
   freeShippingNote: string
   viewCartLabel: string
   checkoutLabel: string
   emptyLabel: string
   className?: string
}>) {
   return (
      <div
         className={cn(
            'w-80 rounded-2xl border border-border bg-popover p-3 shadow-2xl',
            className
         )}
         aria-label={viewCartLabel}
      >
         {data.lines.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
               <ShoppingBasketIcon
                  className="h-10 w-10 text-muted-foreground/40"
                  aria-hidden="true"
               />
               <p className="text-xs text-muted-foreground">{emptyLabel}</p>
            </div>
         ) : (
            <>
               <ul className="flex flex-col divide-y divide-border">
                  {data.lines.slice(0, 3).map((line) => (
                     <li key={line.productId} className="flex items-center gap-2 py-2">
                        <Link
                           href={`/products/${line.productId}`}
                           className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-secondary"
                        >
                           {line.image ? (
                              <Image
                                 src={line.image}
                                 alt={line.title}
                                 fill
                                 sizes="64px"
                                 className="object-contain p-1"
                              />
                           ) : null}
                        </Link>
                        <div className="min-w-0 flex-1">
                           <Link
                              href={`/products/${line.productId}`}
                              className="line-clamp-2 text-[11px] font-medium leading-4 text-foreground hover:text-digikala"
                           >
                              {line.title}
                           </Link>
                           <div className="mt-1 flex items-center justify-between gap-1">
                              <span className="text-[10px] tabular-nums text-muted-foreground">
                                 {faCount.format(line.quantity)} ×
                              </span>
                              <span className="text-[11px] font-bold tabular-nums text-foreground">
                                 {toman.format(line.lineTotal)}
                              </span>
                           </div>
                        </div>
                     </li>
                  ))}
               </ul>
               {data.lines.length > 3 ? (
                  <p className="mt-1 text-center text-[10px] text-muted-foreground">
                     + {faCount.format(data.lines.length - 3)} کالا
                  </p>
               ) : null}

               <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
                  <span className="text-[11px] text-muted-foreground">
                     مجموع
                  </span>
                  <span className="text-sm font-extrabold tabular-nums text-foreground">
                     {toman.format(data.subtotal)}
                     <span className="ms-1 text-[10px] font-medium text-muted-foreground">
                        تومان
                     </span>
                  </span>
               </div>
               <p className="mt-1.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                  <TruckIcon className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                  {freeShippingNote}
               </p>
               <div className="mt-2 grid grid-cols-2 gap-2">
                  <Link
                     href={data.cartHref}
                     className="inline-flex h-10 items-center justify-center rounded-xl border border-digikala text-xs font-bold text-digikala transition hover:bg-digikala-soft"
                  >
                     {viewCartLabel}
                  </Link>
                  <Link
                     href="/checkout"
                     className="inline-flex h-10 items-center justify-center gap-1 rounded-xl bg-digikala text-xs font-bold text-white transition hover:bg-crimson"
                  >
                     {checkoutLabel}
                     <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
                  </Link>
               </div>
            </>
         )}
      </div>
   )
}
