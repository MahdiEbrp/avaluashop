import { Button } from '@/components/ui/button'
import { CompassIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'

/* A 404 that keeps the visitor inside the shop instead of dead-ending. */
export default function NotFound() {
   const t = useTranslations('notFound')

   return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
         <CompassIcon className="h-10 w-10 text-foreground/40" aria-hidden />
         <h1 className="text-2xl font-semibold tracking-normal">{t('title')}</h1>
         <p className="max-w-md text-sm text-foreground/70">
            {t('description')}
         </p>
         <div className="flex gap-2">
            <Button asChild>
               <Link href="/products">{t('browseProducts')}</Link>
            </Button>
            <Button asChild variant="outline">
               <Link href="/">{t('backHome')}</Link>
            </Button>
         </div>
      </div>
   )
}
