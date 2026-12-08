import {
   ADMIN_NAV_GROUPS,
   ADMIN_NAV_ROUTES,
   buildAdminNavGroups,
   buildAdminNavRoutes,
   isRouteActive,
} from '@/components/admin/nav-routes'

test('the menu is grouped by intent, with the dashboard standing alone first', () => {
   expect(ADMIN_NAV_ROUTES.map((route) => route.key)).toEqual([
      'dashboard',
      'orders',
      'payments',
      'products',
      'categories',
      'brands',
      'codes',
      'banners',
      'users',
      'shipping',
      'tax',
      'gateways',
      /* Sits beside the gateways it configures: the captured-messages screen is
         where a fake SMS or email adapter's output is read. */
      'notifications',
      'settings',
   ])

   expect(ADMIN_NAV_GROUPS.map((group) => group.titleKey)).toEqual([
      'groupSales',
      'groupCatalog',
      'groupMarketing',
      'groupSystem',
   ])
})

test('every destination appears exactly once across the groups', () => {
   const grouped = ADMIN_NAV_GROUPS.flatMap((group) =>
      group.items.map((item) => item.href)
   )

   expect(new Set(grouped).size).toBe(grouped.length)
   expect(grouped).toEqual(ADMIN_NAV_ROUTES.slice(1).map((route) => route.href))
})

test('the dashboard is active only on its own route, sections on their subtree', () => {
   expect(isRouteActive('/admin', '/admin')).toBe(true)
   expect(isRouteActive('/admin', '/admin/orders')).toBe(false)
   expect(isRouteActive('/admin/banners', '/admin/banners/new')).toBe(true)
   /* `/admin/brands` must not light up for `/admin/brands-archive`. */
   expect(isRouteActive('/admin/brands', '/admin/brands-archive')).toBe(false)
})

test('a detail route keeps its section highlighted', () => {
   const routes = buildAdminNavRoutes((key) => key, '/admin/banners/new')
   expect(routes.find((route) => route.label === 'banners')?.active).toBe(true)

   const groups = buildAdminNavGroups((key) => key, '/admin/orders/abc')
   const orders = groups
      .flatMap((group) => group.items)
      .find((item) => item.label === 'orders')
   expect(orders?.active).toBe(true)
})
