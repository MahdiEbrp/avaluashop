'use client'

import { cn } from '@/lib/utils'
import messages from '@/message/fa.json'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import Link from 'next/link'
import * as React from 'react'

const commonT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})

const nf = new Intl.NumberFormat('fa-IR')

/** Rows-per-page choices. 25 is the default because 12 cut most catalogues in
 *  half; 100 is the largest that still scans as a list rather than a dump. */
export const PAGE_SIZES = [25, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 25

export interface PaginationBarProps {
   /** 1-based. */
   page: number
   pageSize: number
   /** Rows after filters — the number the range sentence counts to. */
   total: number
   /**
    * A URL template holding `{page}`, e.g. `/admin/products?stock=low&page={page}`.
    *
    * This is a string, not a function, on purpose: every caller of this bar is
    * a Server Component, and React cannot serialise a function across the
    * server/client boundary — passing one threw «Functions cannot be passed
    * directly to Client Components» and took `/admin/products` down with a 500.
    * The template carries the same information (the current filters) in a
    * shape that survives the boundary.
    */
   hrefTemplate: string
   /**
    * A URL template holding `{size}`, e.g.
    * `/admin/products?stock=low&per={size}`. The picker goes to page 1, so the
    * template must not carry a `page` parameter.
    */
   sizeTemplate: string
   /** Rendered between the range sentence and the pager (the CSV button). */
   actions?: React.ReactNode
}

/**
 * Substitutes `{key}` placeholders; the values are always plain numbers.
 *
 * The encoded spelling is handled too: `URLSearchParams` percent-encodes the
 * braces, so a template built with it arrives holding `%7Bpage%7D` and a plain
 * `{page}` search would silently find nothing and leave a raw placeholder in
 * the href.
 */
export function fillTemplate(
   template: string,
   values: Record<string, number>
): string {
   let out = template
   for (const [key, value] of Object.entries(values)) {
      out = out
         .replaceAll(`{${key}}`, String(value))
         .replaceAll(encodeURIComponent(`{${key}}`), String(value))
   }
   return out
}

/**
 * The bar under a table: «نمایش ۱ تا ۲۵ از ۱۲۴», a page-size picker, and the
 * page numbers.
 *
 * It replaced a pair of «قبلی/بعدی» links and a «صفحه ۲ از ۱۱» caption. With
 * two-way paging only, reaching page 7 of a 300-product catalogue meant six
 * clicks; the window below always offers the first page, the last page, and
 * the two neighbours of where you are.
 */
export function PaginationBar({
   page,
   pageSize,
   total,
   hrefTemplate,
   sizeTemplate,
   actions,
}: Readonly<PaginationBarProps>) {
   const totalPages = Math.max(1, Math.ceil(total / pageSize))
   const from = total === 0 ? 0 : (page - 1) * pageSize + 1
   const to = Math.min(page * pageSize, total)
   const pageHref = (next: number) => fillTemplate(hrefTemplate, { page: next })
   const sizeHref = (size: number) => fillTemplate(sizeTemplate, { size })

   return (
      <div className="flex flex-col gap-3 text-xs sm:flex-row sm:items-center sm:justify-between">
         <div className="flex flex-wrap items-center gap-3">
            <p className="text-muted-foreground tabular-nums">
               {commonT('showingRange', {
                  from: nf.format(from),
                  to: nf.format(to),
                  total: nf.format(total),
               })}
            </p>
            <label className="text-muted-foreground flex items-center gap-1.5">
               <span className="sr-only">{commonT('rowsPerPage')}</span>
               <select
                  aria-label={commonT('rowsPerPage')}
                  value={pageSize}
                  onChange={(event) => {
                     /* A native select, not the Radix one: this is a form
                        control inside a bar, and the browser's own menu is
                        keyboard-complete on every platform. */
                     globalThis.location.assign(
                        sizeHref(Number(event.target.value))
                     )
                  }}
                  className="border-input bg-card hover:bg-secondary focus-visible:ring-ring/20 h-8 rounded-sm border px-2 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
               >
                  {PAGE_SIZES.map((size) => (
                     <option key={size} value={size}>
                        {nf.format(size)}
                     </option>
                  ))}
               </select>
            </label>
            {actions}
         </div>

         <nav
            aria-label={commonT('pagination')}
            className="flex items-center gap-1"
         >
            {/* In RTL «قبلی» points right and «بعدی» points left, so each
                arrow is the mirrored one. */}
            <PageLink
               href={pageHref(page - 1)}
               disabled={page <= 1}
               label={commonT('previous')}
            >
               <ChevronRightIcon className="size-4" aria-hidden />
            </PageLink>

            {pageWindow(page, totalPages).map((entry, index) =>
               entry === 'gap' ? (
                  <span
                     key={`gap-${index}`}
                     aria-hidden
                     className="text-muted-foreground px-1"
                  >
                     …
                  </span>
               ) : (
                  <PageLink
                     key={entry}
                     href={pageHref(entry)}
                     current={entry === page}
                     label={nf.format(entry)}
                  >
                     {nf.format(entry)}
                  </PageLink>
               )
            )}

            <PageLink
               href={pageHref(page + 1)}
               disabled={page >= totalPages}
               label={commonT('next')}
            >
               <ChevronLeftIcon className="size-4" aria-hidden />
            </PageLink>
         </nav>
      </div>
   )
}

/**
 * First, last, current, and one neighbour each side — with `gap` where a jump
 * was elided. `totalPages <= 7` is shown in full because eliding two pages in
 * a seven-page list is more confusing than it saves.
 */
export function pageWindow(
   page: number,
   totalPages: number
): (number | 'gap')[] {
   if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, index) => index + 1)
   }

   const pages = new Set<number>([1, totalPages, page, page - 1, page + 1])
   const sorted = [...pages]
      .filter((value) => value >= 1 && value <= totalPages)
      .toSorted((a, b) => a - b)

   const result: (number | 'gap')[] = []
   let previous = 0
   for (const value of sorted) {
      if (value - previous > 1) result.push('gap')
      result.push(value)
      previous = value
   }
   return result
}

function PageLink({
   href,
   children,
   label,
   current = false,
   disabled = false,
}: Readonly<{
   href: string
   children: React.ReactNode
   label: string
   current?: boolean
   disabled?: boolean
}>) {
   const base =
      'inline-flex h-8 min-w-8 items-center justify-center rounded-sm px-2 text-xs tabular-nums transition-colors'

   if (disabled) {
      return (
         <span
            aria-disabled="true"
            aria-label={label}
            className={cn(base, 'text-muted-foreground/40')}
         >
            {children}
         </span>
      )
   }

   if (current) {
      return (
         <span
            aria-current="page"
            aria-label={label}
            className={cn(
               base,
               'bg-primary text-primary-foreground font-medium'
            )}
         >
            {children}
         </span>
      )
   }

   return (
      <Link
         href={href}
         aria-label={label}
         className={cn(
            base,
            'text-muted-foreground hover:bg-secondary hover:text-foreground'
         )}
      >
         {children}
      </Link>
   )
}
