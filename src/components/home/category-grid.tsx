import { cn } from '@/lib/utils'
import type { CategoryTile } from '@/types/home'
import { ArrowLeftIcon } from 'lucide-react'
import Link from 'next/link'
import { SectionHeader } from '@/components/ui/section-header'

const faCount = new Intl.NumberFormat('fa-IR')

const TILE_COLORS = [
   'bg-rose-50 text-rose-600',
   'bg-sky-50 text-sky-600',
   'bg-emerald-50 text-emerald-600',
   'bg-amber-50 text-amber-600',
   'bg-violet-50 text-violet-600',
   'bg-teal-50 text-teal-600',
]

/**
 * «دسته‌بندی‌های پربازدید» — flat category tiles with real product counts.
 * No invented imagery: each tile is a tinted monogram + name + count.
 */
export function CategoryGrid({
   categories,
   title,
   actionLabel,
   actionHref,
   countLabel,
   className,
}: Readonly<{
   categories: CategoryTile[]
   title: string
   actionLabel?: string
   actionHref?: string
   /** e.g. "{count} محصول" — `{count}` is replaced with a fa-IR number. */
   countLabel: string
   className?: string
}>) {
   if (categories.length === 0) return null

   return (
      <section aria-label={title} className={className}>
         <SectionHeader
            title={title}
            actionLabel={actionLabel}
            actionHref={actionHref}
         />
         <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {categories.map((category, index) => (
               <Link
                  key={category.id}
                  href={category.href}
                  className="group flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-3 text-center transition hover:-translate-y-0.5 hover:border-digikala/40 hover:shadow-md"
               >
                  <span
                     aria-hidden="true"
                     className={cn(
                        'flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-black md:h-16 md:w-16 md:text-2xl',
                        TILE_COLORS[index % TILE_COLORS.length]
                     )}
                  >
                     {category.title.trim().slice(0, 1)}
                  </span>
                  <span className="line-clamp-2 min-h-8 text-[11px] font-semibold leading-4 text-foreground md:text-xs">
                     {category.title}
                  </span>
                  <span className="text-[9px] tabular-nums text-muted-foreground">
                     {countLabel.replace(
                        '{count}',
                        faCount.format(category.productCount)
                     )}
                  </span>
               </Link>
            ))}
         </div>
      </section>
   )
}
