'use client'

import { Heading } from '@/components/native/heading'
import { CartContextProvider } from '@/state/Cart'
import { useTranslations } from 'next-intl'

import { CartGrid } from './components/grid'

export default function Cart() {
   const t = useTranslations('cart')

   return (
      <div dir="rtl">
         <CartContextProvider>
            <Heading title={t('title')} description={t('description')} />
            <CartGrid />
         </CartContextProvider>
      </div>
   )
}
