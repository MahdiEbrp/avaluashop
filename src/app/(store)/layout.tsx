import { PromoTopBanner } from '@/components/layout/promo-top-banner'
import { AppInstallBanner } from '@/components/layout/app-install-banner'
import Header from '@/components/layout/header'
import Footer from '@/components/layout/footer'
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav'
import { MobileCategoryDrawer } from '@/components/layout/mobile-category-drawer'
import { BackToTopButton } from '@/components/layout/back-to-top-button'
import { requireInstallation } from '@/lib/install-guard'
import prisma from '@/lib/prisma'
import { MobileMenuProvider } from '@/state/MobileMenu'

/**
 * Every storefront page is wrapped here, so this single guard makes a
 * not-yet-installed deployment unreachable on the storefront. The category
 * rail for the mega menu / drawer is fetched once per request, server-side.
 */
export default async function DashboardLayout({
   children,
}: Readonly<{
   children: React.ReactNode
}>) {
   await requireInstallation()

   const categories = await prisma.category
      .findMany({
         where: { products: { some: { isAvailable: true } } },
         select: {
            id: true,
            title: true,
            _count: { select: { products: true } },
         },
         orderBy: { title: 'asc' },
         take: 9,
      })
      .catch(() => [] as { id: string; title: string; _count: { products: number } }[])

   /* One query for the preview pane: bucket the newest products by category. */
   const categoryIds = new Set(categories.map((category) => category.id))
   const latestProducts =
      categoryIds.size === 0
         ? []
         : await prisma.product
              .findMany({
                 where: {
                    isAvailable: true,
                    categories: { some: { id: { in: [...categoryIds] } } },
                 },
                 select: {
                    id: true,
                    title: true,
                    createdAt: true,
                    categories: {
                       select: { id: true },
                       where: { id: { in: [...categoryIds] } },
                    },
                 },
                 orderBy: { createdAt: 'desc' },
                 take: 72,
              })
              .catch(() => [])

   const productsByCategory = new Map<string, { id: string; title: string }[]>()
   for (const product of latestProducts) {
      for (const category of product.categories) {
         const bucket = productsByCategory.get(category.id) ?? []
         if (bucket.length < 4) {
            bucket.push({ id: product.id, title: product.title })
            productsByCategory.set(category.id, bucket)
         }
      }
   }

   const rail = categories.map((category) => ({
      id: category.id,
      title: category.title,
      productCount: category._count.products,
      products: productsByCategory.get(category.id) ?? [],
   }))

   return (
      <MobileMenuProvider>
         <PromoTopBanner />
         <AppInstallBanner />
         <Header categories={rail} />
         <MobileCategoryDrawer categories={rail} />
         <main className="mx-auto w-full max-w-screen-2xl px-3 pb-20 pt-3 sm:px-5 md:px-6 md:pt-5 lg:px-10 lg:pb-0 xl:px-16 2xl:px-24">
            {children}
         </main>
         <Footer />
         <MobileBottomNav />
         <BackToTopButton />
      </MobileMenuProvider>
   )
}
