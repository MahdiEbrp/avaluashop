'use client'

import { Badge } from '@/components/admin/ui/badge'
import { Button } from '@/components/admin/ui/button'
import { Checkbox } from '@/components/admin/ui/checkbox'
import { StatusBadge } from '@/components/admin/ui/status-badge'
import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
   type ProductSortKey,
   type SortDirection,
   buildProductSortHref,
} from '@/lib/admin/product-filters'
import { getPriceBreakdown } from '@/lib/price'
import { cn, formatter } from '@/lib/utils'
import messages from '@/message/fa.json'
import {
   ArrowDownIcon,
   ArrowUpIcon,
   ArrowUpDownIcon,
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

import { type BulkAction, BulkBar, useBulkSelection } from './bulk-bar'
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
   /**
    * The sort the *page* actually applied, read from the URL by the server.
    * Passed in rather than derived here so the arrow can never claim a column
    * the database did not sort by.
    */
   sort?: { key: ProductSortKey; dir: SortDirection } | null
   /** Every filter, so a sort click keeps them. */
   params?: Record<string, string | undefined>
   /**
    * Runs a bulk action against the selected ids. Optional: the table is also
    * rendered in tests and in read-only previews where there is nothing to POST
    * to, and a selection bar with dead buttons is worse than no bar.
    */
   onBulkAction?: (ids: string[], action: BulkAction) => Promise<void>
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
 * A column header that sorts, with the direction announced properly.
 *
 * `aria-sort` lives on the `<th>`, not on the button: it is a property of the
 * column, and a screen reader reads it once when it enters the header cell.
 * The button is what a pointer and a keyboard use, so both paths exist without
 * one pretending to be the other.
 *
 * Clicking a column that is already active flips it; clicking a new column
 * starts at that column's own default. That default is not arbitrary — price
 * is interesting most-expensive-first and stock is interesting fewest-first,
 * so each gets the direction a shopper of the list would ask for.
 */
/**
 * `aria-sort` is a three-valued attribute, and «none» is not the same as
 * absent: on an unsorted column it tells the reader the column *is* sortable.
 */
function ariaSortValue(
   active: boolean,
   dir: SortDirection | undefined
): 'ascending' | 'descending' | 'none' {
   if (!active) return 'none'
   return dir === 'asc' ? 'ascending' : 'descending'
}

/**
 * The arrow: up, down, or the neutral «this column can be sorted» pair.
 *
 * A plain function returning JSX, not a component. Building `<Icon />` by
 * assigning from a ternary is a component created during render — React
 * remounts it on every keystroke and the icon flickers.
 */
function sortArrow(active: boolean, dir: SortDirection | undefined) {
   const className = cn('size-3.5 shrink-0', active ? 'opacity-100' : 'opacity-40')
   if (!active) {
      return <ArrowUpDownIcon className={className} aria-hidden="true" />
   }
   return dir === 'asc' ? (
      <ArrowUpIcon className={className} aria-hidden="true" />
   ) : (
      <ArrowDownIcon className={className} aria-hidden="true" />
   )
}

function SortHeader({
   columnKey,
   label,
   className,
   sort,
   params,
}: Readonly<{
   columnKey: ProductSortKey
   label: string
   className?: string
   sort: { key: ProductSortKey; dir: SortDirection } | null
   params: Record<string, string | undefined>
}>) {
   const active = sort?.key === columnKey

   return (
      <th
         scope="col"
         aria-sort={ariaSortValue(active, sort?.dir)}
         className={cn(
            'text-muted-foreground px-3 py-2.5 text-start text-xs font-medium whitespace-nowrap',
            className
         )}
      >
         <Link
            href={buildProductSortHref(params, columnKey)}
            /* The icon is decorative: `aria-sort` on the `<th>` already says
               which column and which direction, and reading «ascending» twice
               is noise. `scroll={false}` keeps the header where it was — the
               list is re-sorted in place, not navigated to. */
            scroll={false}
            className={cn(
               'hover:text-foreground -mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors',
               active && 'text-foreground'
            )}
         >
            {label}
            {sortArrow(active, sort?.dir)}
         </Link>
      </th>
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
   sort = null,
   params = {},
   onBulkAction,
}: Readonly<ProductsTableProps>) {
   const bulk = useBulkSelection()
   const selectable = Boolean(onBulkAction)
   const pageIds = React.useMemo(() => data.map((item) => item.id), [data])
   const allSelected = pageIds.length > 0 && bulk.selected.size === pageIds.length

   /* A selection that outlives its rows is a ghost action: after a filter
      change or a page turn, «۳ انتخاب شد» can refer to products no longer on
      screen, and the POST would still run on them. The selection is cleared
      whenever the visible page changes. */
   const firstId = pageIds[0]
   React.useEffect(() => {
      bulk.clear()
      // eslint-disable-next-line react-hooks/exhaustive-deps -- clear() is stable; the ids are the trigger
   }, [firstId, pageIds.length])

   if (data.length === 0) {
      return <EmptyState hasActiveFilters={hasActiveFilters} />
   }

   /* The handler arrives as an argument rather than being read from the prop,
      so the `!onBulkAction` narrowing happens at the render site — a branch
      that is actually reachable and tested («bulk action without a handler»).
      Guarding inside this function instead would be a branch nothing can
      reach, and the coverage floor here is 100% for exactly that reason: an
      unreachable guard reads like a safety net while covering nothing. */
   async function runBulk(handler: NonNullable<typeof onBulkAction>, action: BulkAction) {
      bulk.setBusy(true)
      try {
         await handler([...bulk.selected], action)
         bulk.clear()
      } finally {
         bulk.setBusy(false)
      }
   }

   return (
      <>
         {/* `hidden md:block`: below `md` the cards are the only view. Without
             it both rendered, the same products appeared twice in the
             accessibility tree, and the 640px-wide table forced a horizontal
             scroll on a 375px screen that led nowhere. */}
         {selectable && onBulkAction && (
            <BulkBar
               count={bulk.selected.size}
               onClear={bulk.clear}
               onAction={(action) => runBulk(onBulkAction, action)}
               busy={bulk.busy}
            />
         )}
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
                     {selectable && (
                        /* The header checkbox reflects the *page*, which is what
                           it selects. `aria-label` names that scope, because
                           «انتخاب همه» on a paged table is a promise it cannot
                           keep. */
                        <th scope="col" className="w-10 px-3 py-2.5">
                           <Checkbox
                              checked={allSelected}
                              aria-label={productsT('selectAll')}
                              onCheckedChange={() => {
                                 bulk.setAll(pageIds)
                              }}
                           />
                        </th>
                     )}
                     {/* Sortable: product, price, stock, sales. Category and
                         status are not — «دسته‌بندی» is a two-line cell of two
                         unrelated strings, and sorting a yes/no column gives
                         you two arbitrary-looking groups. Actions is not a
                         column of data at all. */}
                     <SortHeader
                        columnKey="title"
                        label={productsT('colProduct')}
                        /* No floor on the title cell. `min-w-56` (224px) let
                           it grow to 263px, which pushed the table to 794px
                           inside a 718px viewport at 768px: «دسته‌بندی» collapsed
                           to zero width and the pinned action column was
                           clipped. The cell's own content truncates instead. */
                        className="max-w-64"
                        sort={sort}
                        params={params}
                     />
                     <SortHeader
                        columnKey="priceValue"
                        label={productsT('colPrice')}
                        className="w-32"
                        sort={sort}
                        params={params}
                     />
                     <th
                        scope="col"
                        className="text-muted-foreground hidden w-36 px-3 py-2.5 text-start text-xs font-medium whitespace-nowrap min-[900px]:table-cell"
                     >
                        {productsT('colCategory')}
                     </th>
                     <SortHeader
                        columnKey="stock"
                        label={productsT('colStock')}
                        className="w-24"
                        sort={sort}
                        params={params}
                     />
                     <SortHeader
                        columnKey="sales"
                        label={productsT('colSales')}
                        className="hidden w-20 sm:table-cell"
                        sort={sort}
                        params={params}
                     />
                     <th
                        scope="col"
                        className="text-muted-foreground w-32 px-3 py-2.5 text-start text-xs font-medium whitespace-nowrap"
                     >
                        {productsT('colStatus')}
                     </th>
                     <th
                        scope="col"
                        className="bg-card sticky end-0 w-22 min-w-22 border-s border-border px-3 py-2.5 text-start text-xs font-medium whitespace-nowrap"
                     >
                        <span className="text-muted-foreground">
                           {productsT('colActions')}
                        </span>
                     </th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-border">
                  {data.map((item) => (
                     <tr
                        key={item.id}
                        className={cn(
                           'group hover:bg-secondary/60 h-16 transition-colors',
                           bulk.selected.has(item.id) && 'bg-secondary/40'
                        )}
                     >
                        {selectable && (
                           <td className="px-3 py-2">
                              <Checkbox
                                 checked={bulk.selected.has(item.id)}
                                 aria-label={`${productsT('selectRow')}: ${item.title}`}
                                 onCheckedChange={() => {
                                 bulk.toggle(item.id)
                              }}
                              />
                           </td>
                        )}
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
                  className={cn(
                     'bg-card flex items-start gap-3 rounded-lg border border-border p-3',
                     bulk.selected.has(item.id) && 'bg-secondary/40'
                  )}
               >
                  {selectable && (
                     <Checkbox
                        checked={bulk.selected.has(item.id)}
                        className="mt-1.5"
                        aria-label={`${productsT('selectRow')}: ${item.title}`}
                        onCheckedChange={() => {
                                 bulk.toggle(item.id)
                              }}
                     />
                  )}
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
