import Carousel from '@/components/native/Carousel'
import prisma from '@/lib/prisma'
import { ChevronLeftIcon } from 'lucide-react'
import type { Metadata } from 'next'
import { useTranslations } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { DataSection } from './components/data'
import { ProductReviews } from './components/reviews'

export const dynamic = 'force-dynamic'

interface Props {
   params: Promise<{ productId: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
   const [{ productId }, t] = await Promise.all([
      params,
      getTranslations('productDetail'),
   ])
   /* Any published product is reachable by id; the category allow-list used to
      make a valid product 404 in the storefront while the admin panel showed it
      as live. */
   const product = await prisma.product.findFirst({
      where: { id: productId },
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

export default async function Product({
   params,
}: Readonly<{
   params: Promise<{ productId: string }>
}>) {
   const { productId } = await params
   const product = await prisma.product.findFirst({
      where: { id: productId },
      include: { brand: true, categories: true },
   })

   if (!product) notFound()

   return (
      <div dir="rtl" className="pb-8">
         <Breadcrumbs product={product} />
         <div className="mt-6 grid grid-cols-1 items-start gap-5 md:grid-cols-5 md:gap-7">
            <div className="w-full md:sticky md:top-24 md:col-span-2">
               <Carousel images={product.images} alt={product.title} />
            </div>
            <DataSection product={product} />
         </div>
         <ProductReviews productId={product.id} />
      </div>
   )
}

const Breadcrumbs = ({ product }: Readonly<{ product: { title: string } }>) => {
   const t = useTranslations('productDetail')

   return (
      <nav
         className="flex text-muted-foreground"
         aria-label={t('breadcrumbAria')}
      >
         <ol className="inline-flex flex-wrap items-center gap-2">
            <li>
               <Link
                  href="/"
                  className="text-sm font-medium transition-colors hover:text-primary"
               >
                  {t('home')}
               </Link>
            </li>
            <li className="flex items-center gap-2">
               <ChevronLeftIcon className="h-4 w-4" />
               <Link
                  className="text-sm font-medium transition-colors hover:text-primary"
                  href="/products"
               >
                  {t('shop')}
               </Link>
            </li>
            <li aria-current="page" className="flex items-center gap-2">
               <ChevronLeftIcon className="h-4 w-4" />
               <span className="max-w-[60vw] truncate text-sm font-medium text-foreground">
                  {product.title}
               </span>
            </li>
         </ol>
      </nav>
   )
}
