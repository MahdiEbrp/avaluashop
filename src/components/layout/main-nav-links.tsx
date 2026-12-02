import { cn } from '@/lib/utils'
import { ZapIcon } from 'lucide-react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'

/**
 * The desktop link row under the header: a highlighted "شگفت‌انگیزها" plus
 * the store's real routes only.
 */
export function MainNavLinks({ className }: Readonly<{ className?: string }>) {
   const t = useTranslations('mainNav')

   return (
      <nav
         aria-label={t('aria')}
         className={cn('hidden items-center gap-1 lg:flex', className)}
      >
         <Link
            href="/#amazing-offers"
            className="inline-flex h-9 items-center gap-1 px-2 text-xs font-bold text-crimson transition hover:text-digikala"
         >
            <ZapIcon className="h-4 w-4 fill-crimson/15" aria-hidden="true" />
            {t('amazing')}
         </Link>
         <Link
            href="/products"
            className="inline-flex h-9 items-center px-2 text-xs font-medium text-foreground transition hover:text-digikala"
         >
            {t('allProducts')}
         </Link>
         <Link
            href="/blog"
            className="inline-flex h-9 items-center px-2 text-xs font-medium text-foreground transition hover:text-digikala"
         >
            {t('blog')}
         </Link>
         <Link
            href="/about"
            className="inline-flex h-9 items-center px-2 text-xs font-medium text-foreground transition hover:text-digikala"
         >
            {t('about')}
         </Link>
         <Link
            href="/contact"
            className="inline-flex h-9 items-center px-2 text-xs font-medium text-foreground transition hover:text-digikala"
         >
            {t('contact')}
         </Link>
      </nav>
   )
}
