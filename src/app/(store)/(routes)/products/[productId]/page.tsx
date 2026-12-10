import { Breadcrumb } from '@/components/product/breadcrumb'
import { BuyBox } from '@/components/product/buy-box'
import { ExpertReviewSection } from '@/components/product/expert-review-section'
import { KeySpecsSummary } from '@/components/product/key-specs-summary'
import { MobileProductTopBar } from '@/components/product/mobile-product-top-bar'
import { OtherSellersList } from '@/components/product/other-sellers-list'
import { ProductImageGallery } from '@/components/product/product-image-gallery'
import { ProductQASection } from '@/components/product/product-qa-section'
import { ProductSectionTabs } from '@/components/product/product-section-tabs'
import { ProductTitleBlock } from '@/components/product/product-title-block'
import { SellerInfoCard } from '@/components/product/seller-info-card'
import { StickyMobileBuyBar } from '@/components/product/sticky-mobile-buy-bar'
import { TechSpecsTable } from '@/components/product/tech-specs-table'
import { UserReviewsSection } from '@/components/product/user-reviews-section'
import { VariantImageProvider } from '@/components/product/variant-image-context'
import {
   type PdpVariant,
   type VariantOptionInput,
   VariantPurchase,
} from '@/components/product/variant-purchase'
import { WishlistHeart } from '@/components/product/wishlist-heart'
import { buildSpecGroups } from '@/lib/attributes'
import prisma from '@/lib/prisma'
import { getRatingSummaries } from '@/lib/ratings'
import { variantTitleOf } from '@/lib/variants'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'

import { DescriptionDisclosure } from './components/description-disclosure'

export const dynamic = 'force-dynamic'

interface Props {
   params: Promise<{ productId: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
   const [{ productId }, t] = await Promise.all([
      params,
      getTranslations('productDetail'),
   ])
   const product = await prisma.product.findFirst({
      where: { id: productId, status: 'PUBLISHED' },
      select: {
         title: true,
         description: true,
         keywords: true,
         images: true,
      },
   })

   if (!product) return { title: t('notFoundTitle') }

   return {
      title: product.title,
      description: product.description,
      keywords: product.keywords,
      openGraph: {
         title: product.title,
         description: product.description ?? undefined,
         images: product.images,
         type: 'website',
      },
   }
}

const faDigits = new Intl.NumberFormat('fa-IR')

/** Scalar key/value pairs from the free-form `metadata` JSON column. */
function metadataSpecs(metadata: unknown): { label: string; value: string }[] {
   if (metadata === null || typeof metadata !== 'object') return []
   const entries: { label: string; value: string }[] = []
   for (const [key, value] of Object.entries(metadata)) {
      if (entries.length >= 12) break
      if (
         typeof value === 'string' ||
         typeof value === 'number' ||
         typeof value === 'boolean'
      ) {
         entries.push({ label: key, value: String(value) })
      }
   }
   return entries
}

/**
 * The legacy rows to render, if any, plus the warning that says why.
 *
 * Flag it rather than pass it through silently: a product served from the
 * legacy column is a product the migration has not reached yet, and on a
 * catalogue of thousands that count is the only way to know whether the script
 * finished. `warn`, not `error` — the page renders correctly.
 *
 * Hoisted out of the page component for the sonar complexity budget, not for
 * reuse: the branch is one `if` and one `console.warn`, but the page function
 * was already at the ceiling.
 */
function legacySpecsFor(
   productId: string,
   metadata: unknown,
   attributeGroups: unknown[]
): { label: string; value: string }[] {
   if (attributeGroups.length > 0) return []

   const specs = metadataSpecs(metadata)

   if (specs.length > 0) {
      console.warn(
         `[pdp] product ${productId} renders ${specs.length} spec row(s) from legacy metadata; run scripts/migrate-product-metadata.ts`
      )
   }

   return specs
}

export default async function Product({
   params,
}: Readonly<{
   params: Promise<{ productId: string }>
}>) {
   const { productId } = await params
   const [t, pdpT] = await Promise.all([
      getTranslations('productDetail'),
      getTranslations('pdp'),
   ])

   const product = await prisma.product.findFirst({
      where: { id: productId, status: 'PUBLISHED' },
      include: {
         brand: true,
         categories: true,
         /* Variant axes + variants + attribute values: the PDP renders the
            spec table and (next phase) the option pickers from these. */
         options: {
            orderBy: { sortOrder: 'asc' },
            include: { values: { orderBy: { sortOrder: 'asc' } } },
         },
         variants: {
            orderBy: { sortOrder: 'asc' },
            include: {
               optionValues: {
                  include: { optionValue: { include: { option: true } } },
               },
            },
         },
         attributeValues: {
            orderBy: { id: 'asc' },
            /* Only what the definition says is public: a deactivated
               definition (`isActive: false`) is one the admin retired, and
               `showOnProductPage: false` means it is an internal field. Both
               used to render, so an attribute switched off in the panel kept
               appearing on the product page. Filtering here rather than in
               `buildSpecGroups` keeps the storefront contract in the query that
               owns it. */
            where: {
               definition: { isActive: true, showOnProductPage: true },
            },
            /* `definition.group` is what turns the spec table from one box per
               attribute into real sections. */
            include: {
               definition: { include: { group: true } },
               option: true,
            },
         },
      },
   })

   if (!product) notFound()

   const ratingSummaries = await getRatingSummaries([product.id])
   const rating = ratingSummaries.get(product.id) ?? null
   const primaryCategory = product.categories[0]

   /* Variant products swap the static buy box for the picker-driven purchase
      unit; the axes and rows below are its serialisable props. */
   const hasVariants = product.options.length > 0 && product.variants.length > 0
   const variantOptions: VariantOptionInput[] = product.options.map(
      (option) => ({
         id: option.id,
         label: option.title,
         values: option.values.map((value) => ({
            id: value.id,
            label: value.value,
            hex: value.colorCode ?? undefined,
         })),
      })
   )
   const variantRows: PdpVariant[] = product.variants.map((variant) => ({
      id: variant.id,
      isAvailable: variant.isAvailable,
      stock: variant.stock,
      price: variant.price,
      discount: variant.discount,
      image: variant.image,
      title: variantTitleOf(
         variant.optionValues.map((line) => line.optionValue)
      ),
      values: Object.fromEntries(
         variant.optionValues.map((line) => [
            line.optionValue.optionId,
            line.optionValue.id,
         ])
      ),
   }))

   const buyBoxProduct = {
      id: product.id,
      title: product.title,
      description: product.description,
      price: product.price,
      discount: product.discount,
      images: product.images,
      isAvailable: product.isAvailable,
      isFastDelivery: product.isFastDelivery,
      stock: product.stock,
   }
   /* Attribute values are the primary spec source; the legacy free-form
      `metadata` JSON only fills «سایر مشخصات» while no attributes exist.
      See `scripts/migrate-product-metadata.ts` — this fallback is the reason
      that script exists, and it is why a product with only metadata cannot be
      filtered, cannot be required, and never appears in the facet sidebar. */
   const attributeGroups = buildSpecGroups(product.attributeValues, {
      other: pdpT('specsOtherGroup'),
      booleanLabels: [pdpT('specsYes'), pdpT('specsNo')],
      multiSeparator: pdpT('specsMultiSeparator'),
   })
   const extraSpecs = legacySpecsFor(product.id, product.metadata, attributeGroups)

   return (
      <div dir="rtl" className="pb-24 pt-14 md:pt-16 lg:pb-0 lg:pt-4">
         <MobileProductTopBar
            title={product.title}
            productId={product.id}
            shareLabel={pdpT('mobileShareAria')}
            backLabel={pdpT('mobileBackAria')}
            wishlistLabel={t('addToWishlist')}
            removeWishlistLabel={t('removeFromWishlist')}
         />

         <Breadcrumb
            className="mb-3 hidden md:block"
            items={[
               { label: t('home'), href: '/' },
               { label: t('shop'), href: '/products' },
               ...(primaryCategory
                  ? [
                       {
                          label: primaryCategory.title,
                          href: `/products?category=${encodeURIComponent(primaryCategory.title)}`,
                       },
                    ]
                  : []),
               { label: product.title },
            ]}
         />

         {/* The gallery and the variant picker share one selection: picking a
            combination moves the photo. Scoped to this grid so nothing else on
            the page re-renders when a variant is chosen. */}
         <VariantImageProvider>
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-6">
               {/* Gallery */}
               <div className="lg:sticky lg:top-24 lg:col-span-4">
                  <ProductImageGallery
                     images={product.images}
                     alt={product.title}
                     emptyLabel={t('notFoundTitle')}
                     zoomLabel={pdpT('galleryZoomAria')}
                     previousLabel={pdpT('galleryPrevAria')}
                     nextLabel={pdpT('galleryNextAria')}
                  />
               </div>

               {/* Center column: identity + promises */}
               <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
                  <div className="relative">
                     <ProductTitleBlock
                        brand={product.brand}
                        title={product.title}
                        rating={rating}
                        reviewsLabel={`${faDigits.format(rating?.count ?? 0)} دیدگاه`}
                        reviewsHref="#reviews"
                        className="pe-12"
                     />
                     <WishlistHeart
                        productId={product.id}
                        className="absolute end-0 top-0 hidden h-10 w-10 md:inline-flex"
                     />
                  </div>

                  {product.description ? (
                     <DescriptionDisclosure text={product.description} />
                  ) : null}

                  <KeySpecsSummary
                     specs={[
                        ...(product.brand
                           ? [
                                {
                                   key: 'brand',
                                   label: pdpT('techBrand'),
                                   value: product.brand.title,
                                },
                             ]
                           : []),
                        {
                           key: 'availability',
                           label: pdpT('techAvailability'),
                           value: product.isAvailable
                              ? pdpT('inStock')
                              : pdpT('outOfStock'),
                        },
                        {
                           key: 'delivery',
                           label: pdpT('techDelivery'),
                           value: product.isFastDelivery
                              ? pdpT('techFastDelivery')
                              : pdpT('techStandardDelivery'),
                        },
                     ]}
                  />

                  <SellerInfoCard
                     sellerName={pdpT('sellerName')}
                     sellerLabel="فروشنده"
                     promises={[
                        'ضمانت اصالت کالا',
                        '۷ روز مهلت تست و مرجوعی',
                        'ارسال سریع به سراسر کشور',
                        'پرداخت امن و مطمئن',
                     ]}
                  />

                  {/* This storefront is single-vendor today; the list renders
                   itself only when real competing offers exist. */}
                  <OtherSellersList
                     offers={[]}
                     title="فروشندگان دیگر"
                     addLabel="افزودن به سبد"
                  />
               </div>

               {/* Buy box — variant products render the picker-driven unit */}
               {hasVariants ? (
                  <VariantPurchase
                     product={buyBoxProduct}
                     options={variantOptions}
                     variants={variantRows}
                     sellerName={pdpT('sellerName')}
                     className="lg:col-span-3"
                  />
               ) : (
                  <div className="lg:col-span-3">
                     <BuyBox
                        product={buyBoxProduct}
                        sellerName={pdpT('sellerName')}
                     />
                  </div>
               )}
            </div>
         </VariantImageProvider>

         <ProductSectionTabs
            className="mt-6"
            tabs={[
               { id: 'specs', label: pdpT('tabSpecs') },
               { id: 'reviews', label: pdpT('tabReviews') },
               { id: 'qa', label: pdpT('tabQA') },
            ]}
         />

         <div className="mt-4 flex flex-col gap-4">
            <ExpertReviewSection
               review={null}
               title={pdpT('expertTitle')}
               prosLabel={pdpT('expertPros')}
               consLabel={pdpT('expertCons')}
               verdictLabel={pdpT('expertVerdict')}
            />

            <TechSpecsTable
               title={pdpT('specsTitle')}
               groups={[
                  {
                     title: pdpT('generalGroup'),
                     rows: [
                        ...(product.brand
                           ? [
                                {
                                   label: pdpT('techBrand'),
                                   value: product.brand.title,
                                },
                             ]
                           : []),
                        ...(product.categories.length > 0
                           ? [
                                {
                                   label: pdpT('techCategory'),
                                   value: product.categories
                                      .map((category) => category.title)
                                      .join('، '),
                                },
                             ]
                           : []),
                        {
                           label: pdpT('techAvailability'),
                           value: product.isAvailable
                              ? pdpT('inStock')
                              : pdpT('outOfStock'),
                        },
                        {
                           label: pdpT('techDelivery'),
                           value: product.isFastDelivery
                              ? pdpT('techFastDelivery')
                              : pdpT('techStandardDelivery'),
                        },
                     ],
                  },
                  ...attributeGroups,
                  ...(extraSpecs.length > 0
                     ? [{ title: pdpT('specsOtherGroup'), rows: extraSpecs }]
                     : []),
               ]}
            />

            <UserReviewsSection productId={product.id} />

            <ProductQASection
               title={pdpT('qaTitle')}
               emptyTitle={pdpT('qaEmptyTitle')}
               emptyDescription={pdpT('qaEmptyDescription')}
               askLabel={pdpT('qaAsk')}
               contactHref="/contact"
            />
         </div>

         {hasVariants ? null : <StickyMobileBuyBar product={buyBoxProduct} />}
      </div>
   )
}
