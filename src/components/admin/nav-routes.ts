/**
 * Single source of truth for the admin panel navigation. Consumed by both
 * the desktop `MainNav` (inline links, lg and up) and `AdminMobileNav`
 * (collapsible panel on smaller viewports), so the two never drift apart.
 */
export const ADMIN_NAV_ROUTES = [
   { href: '/admin/banners', key: 'banners' },
   { href: '/admin/categories', key: 'categories' },
   { href: '/admin/products', key: 'products' },
   { href: '/admin/orders', key: 'orders' },
   { href: '/admin/payments', key: 'payments' },
   { href: '/admin/settings', key: 'settings' },
   { href: '/admin/shipping', key: 'shipping' },
   { href: '/admin/users', key: 'users' },
   { href: '/admin/brands', key: 'brands' },
   { href: '/admin/codes', key: 'codes' },
] as const

export type AdminNavRouteKey = (typeof ADMIN_NAV_ROUTES)[number]['key']

export const buildAdminNavRoutes = (
   translate: (key: AdminNavRouteKey) => string
) =>
   ADMIN_NAV_ROUTES.map(({ href, key }) => ({
      href,
      label: translate(key),
   }))
