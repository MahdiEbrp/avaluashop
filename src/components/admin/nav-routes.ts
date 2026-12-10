/**
 * Single source of truth for the admin panel navigation.
 *
 * Ten destinations used to sit in one flat row and overflowed it. They are now
 * grouped into four, with "dashboard" as the first item standing alone above
 * the groups. Both the desktop sidebar and the mobile drawer read this list, so
 * the two can never drift apart.
 */
import {
   CreditCard,
   FolderTree,
   Image,
   LayoutDashboard,
   type LucideIcon,
   Mail,
   Package,
   Percent,
   Receipt,
   Settings,
   Shapes,
   ShoppingCart,
   Tag,
   Truck,
   Users,
   Wallet,
} from 'lucide-react'

export interface NavItem {
   href: string
   key: string
   icon: LucideIcon
}

export interface NavGroup {
   /** Translation key for the 12px grey group heading. */
   titleKey: string
   items: NavItem[]
}

export const ADMIN_HOME: NavItem = {
   href: '/admin',
   key: 'dashboard',
   icon: LayoutDashboard,
}

export const ADMIN_NAV_GROUPS: NavGroup[] = [
   {
      titleKey: 'groupSales',
      items: [
         { href: '/admin/orders', key: 'orders', icon: ShoppingCart },
         { href: '/admin/payments', key: 'payments', icon: CreditCard },
      ],
   },
   {
      titleKey: 'groupCatalog',
      items: [
         { href: '/admin/products', key: 'products', icon: Package },
         { href: '/admin/categories', key: 'categories', icon: FolderTree },
         { href: '/admin/brands', key: 'brands', icon: Tag },
         { href: '/admin/attributes', key: 'attributes', icon: Shapes },
      ],
   },
   {
      titleKey: 'groupMarketing',
      items: [
         { href: '/admin/codes', key: 'codes', icon: Percent },
         { href: '/admin/banners', key: 'banners', icon: Image },
      ],
   },
   {
      titleKey: 'groupSystem',
      items: [
         { href: '/admin/users', key: 'users', icon: Users },
         { href: '/admin/shipping', key: 'shipping', icon: Truck },
         { href: '/admin/tax', key: 'tax', icon: Receipt },
         { href: '/admin/gateways', key: 'gateways', icon: Wallet },
         { href: '/admin/notifications', key: 'notifications', icon: Mail },
         { href: '/admin/settings', key: 'settings', icon: Settings },
      ],
   },
]

/** Flat list, in menu order, starting with the dashboard. */
export const ADMIN_NAV_ROUTES: NavItem[] = [
   ADMIN_HOME,
   ...ADMIN_NAV_GROUPS.flatMap((group) => group.items),
]

export type AdminNavRouteKey =
   | 'dashboard'
   | 'orders'
   | 'products'
   | 'payments'
   | 'categories'
   | 'brands'
   | 'attributes'
   | 'users'
   | 'codes'
   | 'shipping'
   | 'tax'
   | 'gateways'
   | 'banners'
   | 'notifications'
   | 'settings'

export interface AdminNavRoute {
   href: string
   label: string
   icon: LucideIcon
   active: boolean
}

export const isRouteActive = (href: string, currentPath: string): boolean =>
   href === '/admin'
      ? currentPath === '/admin' || currentPath === '/admin/'
      : currentPath === href || currentPath.startsWith(`${href}/`)

export const buildAdminNavRoutes = (
   translate: (key: AdminNavRouteKey) => string,
   currentPath: string
): AdminNavRoute[] =>
   ADMIN_NAV_ROUTES.map(({ href, key, icon }) => ({
      href,
      label: translate(key as AdminNavRouteKey),
      icon,
      active: isRouteActive(href, currentPath),
   }))

/**
 * The grouped menu, already localised and with the active flag resolved.
 * The sidebar renders groups; the mobile drawer and the command palette use
 * `buildAdminNavRoutes` instead.
 */
export const buildAdminNavGroups = (
   translate: (key: AdminNavRouteKey) => string,
   currentPath: string
) => [
   {
      titleKey: null as string | null,
      items: [
         {
            href: ADMIN_HOME.href,
            label: translate('dashboard'),
            icon: ADMIN_HOME.icon,
            active: isRouteActive(ADMIN_HOME.href, currentPath),
         },
      ],
   },
   ...ADMIN_NAV_GROUPS.map((group) => ({
      titleKey: group.titleKey,
      items: group.items.map(({ href, key, icon }) => ({
         href,
         label: translate(key as AdminNavRouteKey),
         icon,
         active: isRouteActive(href, currentPath),
      })),
   })),
]
