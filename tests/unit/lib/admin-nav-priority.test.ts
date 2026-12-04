import {
   ADMIN_NAV_ROUTES,
   buildAdminNavRoutes,
} from '@/components/admin/nav-routes'

test('admin navigation is ordered by operational priority and preserves active detail routes', () => {
   expect(ADMIN_NAV_ROUTES.map((route) => route.key)).toEqual([
      'orders',
      'products',
      'payments',
      'categories',
      'brands',
      'users',
      'codes',
      'shipping',
      'banners',
      'settings',
   ])
   const routes = buildAdminNavRoutes((key) => key, '/admin/banners/new')
   expect(routes.find((route) => route.label === 'banners')?.active).toBe(true)
})
