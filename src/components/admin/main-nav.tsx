'use client'

import { cn } from '@/lib/utils'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function MainNav({
   className,
   ...props
}: Readonly<React.HTMLAttributes<HTMLElement>>) {
   const t = useTranslations('adminNav')
   const pathname = usePathname()

   const routes = [
      { href: '/admin/banners', label: t('banners') },
      { href: '/admin/categories', label: t('categories') },
      { href: '/admin/products', label: t('products') },
      { href: '/admin/orders', label: t('orders') },
      { href: '/admin/payments', label: t('payments') },
      { href: '/admin/settings', label: t('settings') },
      { href: '/admin/shipping', label: t('shipping') },
      { href: '/admin/users', label: t('users') },
      { href: '/admin/brands', label: t('brands') },
      { href: '/admin/codes', label: t('codes') },
   ]

   return (
      <nav
         className={cn('flex items-center gap-4 lg:gap-6', className)}
         {...props}
      >
         {routes.map((route) => (
            <Link
               key={route.href}
               href={route.href}
               className={cn(
                  'text-sm transition-colors hover:text-primary',
                  pathname.startsWith(route.href)
                     ? 'font-semibold'
                     : 'font-light text-muted-foreground'
               )}
            >
               {route.label}
            </Link>
         ))}
      </nav>
   )
}
