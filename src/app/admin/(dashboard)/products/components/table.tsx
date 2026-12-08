'use client'

import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { StatusBadge } from '@/components/admin/ui/status-badge'
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { getPriceBreakdown } from '@/lib/price'
import { cn, formatter } from '@/lib/utils'
import messages from '@/message/fa.json'
import {
   EllipsisVerticalIcon,
   ExternalLinkIcon,
   PackageOpenIcon,
   PencilIcon,
   PlusIcon,
   SearchXIcon,
   XIcon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import Image from 'next/image'
import Link from 'next/link'
import * as React from 'react'

import { LOW_STOCK_THRESHOLD } from './constants'

export interface ProductColumn {
   id: string
   title: string
   /** Raw integers, needed for the live breakdown rendered in the row. */
   priceValue: number
   discountValue: number
   category: string
   brand: string
   sales: number
   stock: number
   isAvailable: boolean
   image: string | null
}

const productsT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminProducts',
})

interface ProductsTableProps {
   data: ProductColumn[]
   /**
    * Distinguishes «store has no products yet» from «filters matched nothing»
    * so the empty state can offer the right recovery.
    */
   hasActiveFilters?: boolean
   /** Marks the table as refreshing while a filter round-trips. */
   loading?: boolean
}

/** The 56px thumb, 48px of image plus the hairline. */
function Thumb({ item }: Readonly<{ item: ProductColumn }>) {
   return (
      <span className="bg-secondary grid size-12 shrink-0 place-items-center overflow-hidden rounded-sm border border-border">
         {item.image ? (
            <Image
               src={item.image}
               alt={item.title}
               width={48}
               height={48}
               className="size-12 object-cover"
            />
         ) : (
            <PackageOpenIcon
               className="text-muted-foreground size-5"
               aria-hidden="true"
            />
         )}
      </span>
   )
}

/**
 * Stock as a number plus a 4px bar. Three steps, three colours, so the bar is
 * readable without a legend; the number stays for the exact value and is what
 * a screen reader gets.
 */
function stockTone(stock: number): string {
   if (stock === 0) return 'bg-tone-danger'
   if (stock <= LOW_STOCK_THRESHOLD) return 'bg-tone-warning'
   return 'bg-tone-success'
}

/**
 * Width of the stock bar, as a percentage of a 50-unit shelf.
 *
 * The bar is measured against 50 because a warehouse and a single pair should
 * not look equally full; it floors at 8% so «one left» is still a visible dot,
 * and caps at 100% so nothing overflows the track. Stock 0 never reaches here
 * — it renders the red «ناموجود» badge instead.
 */
function stockWidth(stock: number): string {
   return `${Math.max(Math.min(stock / 50, 1) * 100, 8)}%`
}

function StockCell({ stock }: Readonly<{ stock: number }>) {
   const tone = stockTone(stock)

   if (stock === 0) {
      return <Badge tone="danger">{productsT('stockOutBadge')}</Badge>
   }

   return (
      <div className="flex min-w-16 flex-col gap-1">
         <span className="text-xs font-medium tabular-nums">
            {formatter.number(stock)}
         </span>
         <span
            aria-hidden
            className="bg-secondary h-1 w-full overflow-hidden rounded-full"
         >
            <span
               className={cn(
                  'block h-full w-(--stock-width) rounded-full',
                  tone
               )}
               style={
                  { '--stock-width': stockWidth(stock) } as React.CSSProperties
               }
            />
         </span>
      </div>
   )
}

/**
 * Availability and stock used to be two columns that could disagree: an
 * "available" product with zero stock, with nothing on the row saying so.
 * Availability is now a state chip and stock is a number; when they disagree
 * the row says so in words.
 */
function AvailabilityCell({
   value,
   stock,
}: Readonly<{ value: boolean; stock: number }>) {
   const outOfStock = stock === 0

   return (
      <div className="flex flex-col gap-1">
         <StatusBadge status={value ? 'success' : 'neutral'}>
            {value ? productsT('statusActive') : productsT('statusDraft')}
         </StatusBadge>
         {value && outOfStock ? (
            <span className="text-tone-danger-text text-xs">
               {productsT('activeOutOfStock')}
            </span>
         ) : null}
      </div>
   )
}

function PriceCell({ item }: Readonly<{ item: ProductColumn }>) {
   const breakdown = getPriceBreakdown(item.priceValue, item.discountValue)

   return (
      <div className="flex flex-col gap-0.5">
         {/* The bold line is what the customer pays; the struck-through one is
            the list price it was cut from. This used to print `priceValue` above
            `breakdown.price` — the same number twice, since `breakdown.price` is
            the undiscounted price — while `finalPrice` appeared nowhere, so the
            only place a discounted product showed its real price was the wizard
            preview. `formatter.format` already appends «تومان»; adding the unit
            again printed «… تومان تومان». */}
         {/* `whitespace-nowrap` on both lines. The formatter appends «تومان», and
            at the table's column width that wrapped «۱٬۸۰۰٬۰۰۰» and «تومان»
            onto two lines — 48px of text in a 65px row — which pushed the struck
            price into the row below and read as overlapping numbers. */}
         <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
            {formatter.format(breakdown.finalPrice)}
         </span>
         {breakdown.discount > 0 ? (
            <span className="text-muted-foreground text-xs whitespace-nowrap tabular-nums line-through">
               {formatter.format(breakdown.price)}
            </span>
         ) : null}
      </div>
   )
}

/**
 * The row's actions.
 *
 * The menu is a `Popover` on purpose: it used to be an `absolute` div inside the
 * table's `overflow-x-auto` wrapper, which clipped it — the wrapper scrolls
 * horizontally, so it is also a clipping context, and the pinned action column
 * meant the menu was cut off exactly where you needed it. A popover renders in a
 * portal, so no ancestor can clip it and no ancestor picks up its scroll.
 *
 * "View on site" stays a link in the row (it is the common case) and is *not*
 * repeated inside the menu; duplication made a two-item menu look like three
 * actions. "Duplicate" and "Archive" are gone: the first pointed at
 * `/admin/products/new?from=…`, which the new-product page never read, so it
 * opened a blank form; the second was a greyed-out `<span>` with no handler.
 * A dead control is worse than a missing one — it looks like a bug in the app
 * rather than a feature that was never finished.
 */
/**
 * The row's actions.
 *
 * The menu is a `DropdownMenu`, not an `absolute` div inside the table: the
 * table's `overflow-x-auto` wrapper is a clipping context, so the menu was cut
 * off exactly where it was needed, and the pinned action column made that worse.
 * A Radix menu renders in a portal, so nothing clips it, and it comes with the
 * keyboard behaviour (arrow keys, Escape, focus return) that `role="menu"` on a
 * div promised but never implemented.
 *
 * "View on site" lives only in the menu. It used to be an icon on the row *and*
 * a menu item, so the same destination appeared twice and a two-action row
 * looked like three. "Duplicate" and "Archive" are gone: the first pointed at
 * `/admin/products/new?from=…`, which the new-product page never read, and the
 * second was muted text with no handler.
 */
function RowActions({ id }: Readonly<{ id: string }>) {
   return (
      <div className="flex items-center justify-end gap-1">
         <Button
            asChild
            variant="ghost"
            size="icon-sm"
            aria-label={productsT('editProduct')}
         >
            <Link href={`/admin/products/${id}`}>
               <PencilIcon className="size-4" aria-hidden />
            </Link>
         </Button>
         <DropdownMenu>
            <DropdownMenuTrigger asChild>
               <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={productsT('actions')}
               >
                  <EllipsisVerticalIcon className="size-4" aria-hidden />
               </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
               <DropdownMenuItem asChild>
                  <Link href={`/admin/products/${id}`}>
                     <PencilIcon className="size-3.5" aria-hidden />
                     {productsT('editProduct')}
                  </Link>
               </DropdownMenuItem>
               <DropdownMenuItem asChild>
                  <Link
                     href={`/products/${id}`}
                     target="_blank"
                     rel="noreferrer"
                  >
                     <ExternalLinkIcon className="size-3.5" aria-hidden />
                     {productsT('viewOnSite')}
                  </Link>
               </DropdownMenuItem>
            </DropdownMenuContent>
         </DropdownMenu>
      </div>
   )
}

function EmptyState({
   hasActiveFilters,
}: Readonly<{ hasActiveFilters: boolean }>) {
   if (!hasActiveFilters) {
      return (
         <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card px-6 py-14 text-center">
            <span className="bg-secondary text-muted-foreground grid size-14 place-items-center rounded-lg">
               <PackageOpenIcon className="size-7" aria-hidden="true" />
            </span>
            <p className="text-base font-semibold">
               {productsT('productsFreshTitle')}
            </p>
            <p className="text-muted-foreground max-w-md text-xs">
               {productsT('productsFreshDescription')}
            </p>
            <Button asChild size="sm" className="mt-1">
               <Link href="/admin/products/new">
                  <PlusIcon className="size-4" aria-hidden="true" />
                  {productsT('productsFreshCta')}
               </Link>
            </Button>
         </div>
      )
   }

   return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card px-6 py-14 text-center">
         <span className="bg-secondary text-muted-foreground grid size-14 place-items-center rounded-lg">
            <SearchXIcon className="size-7" aria-hidden="true" />
         </span>
         <p className="text-base font-semibold">
            {productsT('productsEmptyTitle')}
         </p>
         <p className="text-muted-foreground max-w-md text-xs">
            {productsT('productsEmptyDescription')}
         </p>
         <Button asChild size="sm" variant="outline" className="mt-1">
            <Link href="/admin/products">
               <XIcon className="size-4" aria-hidden="true" />
               {productsT('productsEmptyClear')}
            </Link>
         </Button>
      </div>
   )
}

/**
 * The products table.
 *
 * Two things were broken at 768–850px: the wrapper had `overflow-hidden`, which
 * cut the action column off instead of scrolling to it, and the action column
 * scrolled away with everything else so a row could not be acted on without
 * scrolling back. It is now `overflow-x-auto` with the action column pinned at
 * the inline-end edge, and the category/brand column is hidden under 900px so
 * the table is narrower before it ever needs to scroll.
 *
 * Rows are 64px, the header is sticky, and hover is a tint — not a lift, which
 * made the row jump under a pointer that was already moving.
 */
export function ProductsTable({
   data,
   hasActiveFilters = false,
   loading = false,
}: Readonly<ProductsTableProps>) {
   if (data.length === 0) {
      return <EmptyState hasActiveFilters={hasActiveFilters} />
   }

   return (
      <>
         {/* `hidden md:block`: below `md` the cards are the only view. Without
             it both rendered, the same products appeared twice in the
             accessibility tree, and the 640px-wide table forced a horizontal
             scroll on a 375px screen that led nowhere. */}
         <div
            className={cn(
               'bg-card hidden w-full overflow-x-auto rounded-lg border border-border md:block',
               loading && 'opacity-60 transition-opacity'
            )}
            aria-busy={loading || undefined}
         >
            <table className="w-full min-w-160 text-sm">
               <thead className="bg-card sticky top-0 z-10">
                  <tr className="border-b border-border">
                     {[
                        /* No floor on the title cell. `min-w-56` (224px) let
                           it grow to 263px, which pushed the table to 794px
                           inside a 718px viewport at 768px: «دسته‌بندی» collapsed
                           to zero width and the pinned action column was
                           clipped. The cell's own content truncates instead. */
                        { key: 'colProduct', className: 'max-w-64' },
                        { key: 'colPrice', className: 'w-32' },
                        {
                           key: 'colCategory',
                           className: 'hidden w-36 min-[900px]:table-cell',
                        },
                        { key: 'colStock', className: 'w-24' },
                        {
                           key: 'colSales',
                           className: 'hidden w-20 sm:table-cell',
                        },
                        { key: 'colStatus', className: 'w-32' },
                        {
                           key: 'colActions',
                           className:
                              'bg-card sticky end-0 w-22 min-w-22 border-s border-border',
                        },
                     ].map(({ key, className }) => (
                        <th
                           key={key}
                           scope="col"
                           className={cn(
                              'text-muted-foreground px-3 py-2.5 text-start text-xs font-medium whitespace-nowrap',
                              className
                           )}
                        >
                           {productsT(key as never)}
                        </th>
                     ))}
                  </tr>
               </thead>
               <tbody className="divide-y divide-border">
                  {data.map((item) => (
                     <tr
                        key={item.id}
                        className="group hover:bg-secondary/60 h-16 transition-colors"
                     >
                        {/* Every string in this cell has to be able to shrink,
                            or the column's min-content is a 26-character cuid and
                            the whole table overflows. `truncate` sets
                            `white-space: nowrap`, which makes min-content equal
                            to the full string — so the id gets `block` + the
                            container a `w-0` grown by `flex-1`, letting it
                            truncate against a width it does not define. */}
                        <td className="px-3 py-2">
                           <div className="flex min-w-0 items-center gap-2.5">
                              <Thumb item={item} />
                              <div className="flex w-0 min-w-0 flex-1 flex-col gap-0.5">
                                 <span
                                    className="line-clamp-2 text-xs font-medium leading-snug wrap-anywhere"
                                    title={item.title}
                                 >
                                    {item.title.trim() || '؟'}
                                 </span>
                                 <span className="text-muted-foreground block truncate font-mono text-xs">
                                    {item.id}
                                 </span>
                              </div>
                           </div>
                        </td>
                        <td className="w-32 px-3 py-2">
                           <PriceCell item={item} />
                        </td>
                        <td className="hidden px-3 py-2 min-[900px]:table-cell">
                           <span className="block truncate text-xs font-medium">
                              {item.category}
                           </span>
                           <span className="text-muted-foreground block truncate text-xs">
                              {item.brand}
                           </span>
                        </td>
                        <td className="px-3 py-2">
                           <StockCell stock={item.stock} />
                        </td>
                        <td className="text-muted-foreground hidden px-3 py-2 text-xs tabular-nums sm:table-cell">
                           {formatter.number(item.sales)}
                        </td>
                        <td className="px-3 py-2">
                           <AvailabilityCell
                              value={item.isAvailable}
                              stock={item.stock}
                           />
                        </td>
                        {/* Pinned so a row is always actionable, however far the
                            table is scrolled sideways. */}
                        <td className="bg-card group-hover:bg-secondary/60 sticky end-0 w-22 min-w-22 border-s border-border px-2 py-2 transition-colors">
                           <RowActions id={item.id} />
                        </td>
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>

         {/* Below md the same data as cards: a horizontally scrolling table on a
             375px screen is a dead end, not a compromise. */}
         <ul className="grid gap-2 md:hidden">
            {data.map((item) => (
               <li
                  key={item.id}
                  className="bg-card flex items-start gap-3 rounded-lg border border-border p-3"
               >
                  <Thumb item={item} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                     <span className="line-clamp-2 text-xs font-medium">
                        {item.title.trim() || '؟'}
                     </span>
                     <div className="flex flex-wrap items-center gap-2">
                        <AvailabilityCell
                           value={item.isAvailable}
                           stock={item.stock}
                        />
                        {/* The number behind the availability chip: on the
                            card there is no column to separate them. */}
                        <span className="text-muted-foreground text-xs tabular-nums">
                           {formatter.number(item.stock)}
                        </span>
                     </div>
                     <PriceCell item={item} />
                  </div>
                  <RowActions id={item.id} />
               </li>
            ))}
         </ul>
      </>
   )
}
