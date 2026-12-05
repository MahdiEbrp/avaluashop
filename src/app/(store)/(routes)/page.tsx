import prisma from '@/lib/prisma'
import { getRatingSummaries } from '@/lib/ratings'
import { getSoldCounts } from '@/lib/sales'
import { soldPercent } from '@/lib/price'
import {
   toProductSummary,
   VARIANT_CARD_INCLUDE,
} from '@/lib/product-mapper'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'

import {
   HeroSlider,
} from '@/components/home/hero-slider'
import { ShortcutIcons } from '@/components/home/shortcut-icons'
import { AmazingOffersSection } from '@/components/home/amazing-offers-section'
import { PromoBannerGrid } from '@/components/home/promo-banner-grid'
import { CategoryGrid } from '@/components/home/category-grid'
import { ProductCarouselSection } from '@/components/home/product-carousel-section'
import { BrandStrip } from '@/components/home/brand-strip'
import { MagSection } from '@/components/home/mag-section'
import { SeoTextBlock } from '@/components/home/seo-text-block'
import type {
   AmazingOffer,
   BrandItem,
   CategoryTile,
   HeroBanner,
   MagArticle,
   PromoBanner,
   ShortcutItem,
} from '@/types/home'

export const revalidate = 60

/* Deterministic icon cycle for category-derived shortcuts. */
const SHORTCUT_ICONS: ShortcutItem['icon'][] = [
   'phone',
   'laptop',
   'watch',
   'headphones',
   'cable',
   'bag',
   'gift',
   'shirt',
   'sparkles',
   'home',
]

function endOfLocalDay(): string {
   const date = new Date()
   date.setHours(23, 59, 59, 999)
   return date.toISOString()
}

export default async function Index() {
   const t = await getTranslations('home')

   const [
      products,
      discounted,
      categories,
      banners,
      brands,
      posts,
   ] = await Promise.all([
      prisma.product.findMany({
         where: { status: 'PUBLISHED', isAvailable: true },
         include: { brand: true, categories: true, ...VARIANT_CARD_INCLUDE },
         orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
         take: 10,
      }),
      prisma.product.findMany({
         where: { status: 'PUBLISHED', isAvailable: true, discount: { gt: 0 } },
         include: { brand: true, categories: true, ...VARIANT_CARD_INCLUDE },
         orderBy: { discount: 'desc' },
         take: 12,
      }),
      prisma.category.findMany({
         where: {
            products: { some: { status: 'PUBLISHED', isAvailable: true } },
         },
         select: {
            id: true,
            title: true,
            _count: { select: { products: true } },
         },
         orderBy: { products: { _count: 'desc' } },
         take: 12,
      }),
      prisma.banner.findMany({
         select: {
            id: true,
            label: true,
            image: true,
            categories: { select: { title: true } },
         },
         orderBy: { createdAt: 'desc' },
         take: 5,
      }),
      prisma.brand.findMany({
         where: { products: { some: { status: 'PUBLISHED', isAvailable: true } } },
         select: { id: true, title: true, logo: true },
         orderBy: { title: 'asc' },
         take: 12,
      }),
      prisma.blog.findMany({
         orderBy: { createdAt: 'desc' },
         take: 4,
         select: {
            slug: true,
            title: true,
            image: true,
            description: true,
            createdAt: true,
         },
      }),
   ])

   const allIds = [...products, ...discounted].map((product) => product.id)
   const [ratings, soldCounts] = await Promise.all([
      getRatingSummaries(allIds),
      getSoldCounts(discounted.map((product) => product.id)),
   ])

   /* «پیشنهاد شگفت‌انگیز»: highest discount percent first, six items. */
   const offers: AmazingOffer[] = discounted
      .map((product) => ({
         product,
         percent:
            product.price > 0
               ? Math.min(100, Math.round((product.discount / product.price) * 100))
               : 0,
      }))
      .toSorted((a, b) => b.percent - a.percent)
      .slice(0, 6)
      .map(({ product }) => {
         const sold = soldCounts.get(product.id) ?? 0
         return {
            id: product.id,
            title: product.title,
            image: product.images[0] ?? null,
            price: product.price,
            discount: product.discount,
            isFastDelivery: product.isFastDelivery,
            stock: product.stock,
            soldCount: sold,
            soldPercent: soldPercent(sold, product.stock),
         }
      })

   const heroBanners: HeroBanner[] = banners.map((banner) => ({
      id: banner.id,
      label: banner.label,
      image: banner.image,
      href: banner.categories[0]?.title
         ? `/products?category=${encodeURIComponent(banner.categories[0].title)}`
         : '/products',
   }))

   const promoBanners: PromoBanner[] = banners.slice(0, 4).map((banner) => ({
      id: banner.id,
      label: banner.label,
      image: banner.image,
      href: banner.categories[0]?.title
         ? `/products?category=${encodeURIComponent(banner.categories[0].title)}`
         : '/products',
   }))

   const categoryTiles: CategoryTile[] = categories.map((category) => ({
      id: category.id,
      title: category.title,
      href: `/products?category=${encodeURIComponent(category.title)}`,
      productCount: category._count.products,
   }))

   const shortcuts: ShortcutItem[] = categories.slice(0, 10).map((category, index) => ({
      id: category.id,
      label: category.title,
      href: `/products?category=${encodeURIComponent(category.title)}`,
      icon: SHORTCUT_ICONS[index % SHORTCUT_ICONS.length],
   }))

   const brandItems: BrandItem[] = brands.map((brand) => ({
      id: brand.id,
      title: brand.title,
      logo: brand.logo ?? null,
      href: `/products?brand=${encodeURIComponent(brand.title)}`,
   }))

   const magArticles: MagArticle[] = posts.map((post) => ({
      slug: post.slug,
      title: post.title,
      image: post.image,
      description: post.description,
      publishedAt: post.createdAt.toISOString(),
      href: `/blog/${post.slug}`,
   }))

   const featuredProducts = products.map((product) =>
      toProductSummary(product, ratings.get(product.id))
   )
   const discountedProducts = discounted.map((product) =>
      toProductSummary(product, ratings.get(product.id))
   )

   return (
      <div className="flex flex-col gap-5 pb-6 md:gap-8" dir="rtl">
         <HeroSlider
            banners={heroBanners}
            ariaLabel={t('heroSliderLabel')}
            previousLabel={t('prevSlide')}
            nextLabel={t('nextSlide')}
         />

         {/* Fallback hero when the admin has not added any banner yet. */}
         {heroBanners.length === 0 ? (
            <section className="relative isolate overflow-hidden rounded-3xl border border-primary/10 bg-gradient-to-l from-secondary via-background to-muted px-6 py-12 text-center md:py-16">
               <h1 className="mx-auto max-w-2xl text-2xl font-black leading-relaxed text-foreground md:text-4xl">
                  {t('heroTitle')}
               </h1>
               <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-muted-foreground">
                  {t('heroSubtitle')}
               </p>
               <Link
                  href="/products"
                  className="mt-6 inline-flex h-12 items-center rounded-xl bg-digikala px-6 text-sm font-bold text-white transition hover:bg-crimson"
               >
                  {t('browseShop')}
               </Link>
            </section>
         ) : null}

         <ShortcutIcons items={shortcuts} ariaLabel={t('shortcutsLabel')} />

         <AmazingOffersSection
            offers={offers}
            endsAt={endOfLocalDay()}
            title={t('amazingTitle')}
            endsInLabel={t('amazingEndsIn')}
            seeAllHref="/products?sort=least_expensive"
            seeAllLabel={t('amazingSeeAll')}
            soldLabel={t('amazingSold')}
         />

         <ProductCarouselSection
            title={t('discountedTitle')}
            products={discountedProducts}
            actionLabel={t('discountedSeeAll')}
            actionHref="/products?sort=least_expensive"
         />

         <PromoBannerGrid
            banners={promoBanners}
            ariaLabel={t('promoGridLabel')}
         />

         <CategoryGrid
            categories={categoryTiles}
            title={t('categoriesTitle2')}
            actionLabel={t('discountedSeeAll')}
            actionHref="/products"
            countLabel={t.raw('categoryCount') as string}
         />

         <ProductCarouselSection
            title={t('newArrivalsTitle')}
            products={featuredProducts}
            actionLabel={t('newArrivalsSeeAll')}
            actionHref="/products"
         />

         <BrandStrip
            brands={brandItems}
            title={t('brandsTitle')}
            ariaLabel={t('brandsLabel')}
         />

         <MagSection
            articles={magArticles}
            title={t('magTitle')}
            seeAllLabel={t('magSeeAll')}
            seeAllHref="/blog"
            ariaLabel={t('magLabel')}
         />

         <SeoTextBlock
            content={{
               title: t('seoTitle'),
               body: t('seoBody'),
               href: '/products',
            }}
            expandLabel={t('seoExpand')}
            collapseLabel={t('seoCollapse')}
         />
      </div>
   )
}
