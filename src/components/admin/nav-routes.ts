/**
 * Single source of truth for the admin panel navigation. Consumed by both
 * the desktop `MainNav` (inline links, lg and up) and `AdminMobileNav`
 * (collapsible panel on smaller viewports), so the two never drift apart.
 */
import {
   CreditCard,
   Image,
   Layers,
   Package,
   Percent,
   Settings,
   ShoppingCart,
   Tag,
   Truck,
   Users,
   type LucideIcon,
} from 'lucide-react'

export const ADMIN_NAV_ROUTES = [
   { href: '/admin/products', key: 'products', icon: Package },
   { href: '/admin/orders', key: 'orders', icon: ShoppingCart },
   { href: '/admin/payments', key: 'payments', icon: CreditCard },
   { href: '/admin/categories', key: 'categories', icon: Layers },
   { href: '/admin/brands', key: 'brands', icon: Tag },
   { href: '/admin/codes', key: 'codes', icon: Percent },
   { href: '/admin/shipping', key: 'shipping', icon: Truck },
   { href: '/admin/banners', key: 'banners', icon: Image },
   { href: '/admin/users', key: 'users', icon: Users },
   { href: '/admin/settings', key: 'settings', icon: Settings },
] as const

export type AdminNavRouteKey = (typeof ADMIN_NAV_ROUTES)[number]['key']

export interface AdminNavRoute {
   href: string
   label: string
   icon: LucideIcon
   active: boolean
}

export const buildAdminNavRoutes = (
   translate: (key: AdminNavRouteKey) => string,
   currentPath: string
): AdminNavRoute[] =>
   ADMIN_NAV_ROUTES.map(({ href, key, icon }) => ({
      href,
      label: translate(key),
      icon,
      active:
         currentPath === href || currentPath.startsWith(`${href}/`),
   }))
