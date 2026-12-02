'use client'

import { ProductCard } from '@/components/product/product-card'
import { toProductSummary } from '@/lib/product-mapper'
import { Heading } from '@/components/native/heading'
import { Button } from '@/components/ui/button'
import { useAuthenticated } from '@/hooks/useAuthentication'
import type { ProductWithIncludes } from '@/types/prisma'
import { HeartIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useEffect, useState } from 'react'

export default function WishlistPage() {
   const t = useTranslations('wishlist')
   const { authenticated } = useAuthenticated()
   const [products, setProducts] = useState<ProductWithIncludes[]>([])
   const [loading, setLoading] = useState(true)

   useEffect(() => {
      async function getWishlist() {
         try {
            setLoading(true)
            const response = await fetch('/api/wishlist', {
               cache: 'no-store',
            })
            const result: unknown = await response.json()
            setProducts(
               Array.isArray(result) ? (result as ProductWithIncludes[]) : []
            )
         } catch (error) {
            console.error({ error })
         } finally {
            setLoading(false)
         }
      }

      if (authenticated) void getWishlist()
   }, [authenticated])

   function renderWishlistBody() {
      if (!authenticated) {
         return (
            <div className="rounded-2xl border border-border bg-card px-6 py-12 text-center">
               <HeartIcon className="mx-auto h-8 w-8 text-primary" />
               <p className="mt-3 font-semibold">{t('loginPrompt')}</p>
               <Button asChild className="mt-5">
                  <Link href="/login">{t('loginButton')}</Link>
               </Button>
            </div>
         )
      }
      if (loading) {
         return (
            <div
               role="status"
               className="rounded-2xl border border-border bg-card px-6 py-12 text-center text-sm text-muted-foreground"
            >
               {t('loading')}
            </div>
         )
      }
      if (products.length > 0) {
         const summaries = products.map((product) => toProductSummary(product))
         return (
            <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
               {summaries.map((summary) => (
                  <ProductCard key={summary.id} product={summary} />
               ))}
            </div>
         )
      }
      return (
         <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
            <HeartIcon className="mx-auto h-8 w-8 text-primary" />
            <p className="mt-3 font-semibold">{t('emptyTitle')}</p>
            <p className="mt-2 text-sm text-muted-foreground">
               {t('emptyDescription')}
            </p>
            <Button asChild className="mt-5">
               <Link href="/products">{t('exploreShop')}</Link>
            </Button>
         </div>
      )
   }

   return (
      <div dir="rtl" className="pb-8">
         <Heading title={t('title')} description={t('description')} />
         {renderWishlistBody()}
      </div>
   )
}
