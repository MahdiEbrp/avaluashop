import { cn } from '@/lib/utils'
import { ChevronLeftIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

export interface BreadcrumbItem {
   label: string
   href?: string
}

/**
 * RTL breadcrumb (خانه / فروشگاه / دسته / عنوان). The last item renders as
 * current page text. Emits aria-current="page" and a nav landmark.
 */
export function Breadcrumb({
   items,
   className,
}: Readonly<{
   items: BreadcrumbItem[]
   className?: string
}>) {
   const t = useTranslations('productDetail')

   if (items.length === 0) return null

   return (
      <nav aria-label={t('breadcrumbAria')} className={cn('text-muted-foreground', className)}>
         <ol className="inline-flex flex-wrap items-center gap-1.5">
            {items.map((item, index) => {
               const isLast = index === items.length - 1
               return (
                  <li key={`${item.label}-${index}`} className="flex items-center gap-1.5">
                     {index > 0 ? (
                        <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
                     ) : null}
                     {isLast || !item.href ? (
                        <span
                           aria-current={isLast ? 'page' : undefined}
                           className="max-w-[55vw] truncate text-xs font-medium text-foreground md:max-w-96 md:text-sm"
                        >
                           {item.label}
                        </span>
                     ) : (
                        <Link
                           href={item.href}
                           className="text-xs font-medium transition-colors hover:text-digikala md:text-sm"
                        >
                           {item.label}
                        </Link>
                     )}
                  </li>
               )
            })}
         </ol>
      </nav>
   )
}
