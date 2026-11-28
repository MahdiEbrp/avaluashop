'use client'

import { cn } from '@/lib/utils'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function MainNav({
   className,
   ...props
}: Readonly<React.HTMLAttributes<HTMLElement>>) {
   const pathname = usePathname()

   const routes = [
      { href: '/admin/banners', label: 'بنرها' },
      { href: '/admin/categories', label: 'دسته‌بندی‌ها' },
      { href: '/admin/products', label: 'محصولات' },
      { href: '/admin/orders', label: 'سفارش‌ها' },
      { href: '/admin/payments', label: 'پرداخت‌ها' },
      { href: '/admin/settings', label: 'تنظیمات' },
      { href: '/admin/shipping', label: 'ارسال' },
      { href: '/admin/users', label: 'مشتریان' },
      { href: '/admin/brands', label: 'برندها' },
      { href: '/admin/codes', label: 'کدهای تخفیف' },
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
