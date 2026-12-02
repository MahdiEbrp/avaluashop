import config from '@/config/site'
import messages from '@/message/fa.json'
import { CityProvider } from '@/state/City'
import { ModalProvider } from '@/providers/modal-provider'
import { ThemeProvider } from '@/providers/theme-provider'
import { ToastProvider } from '@/providers/toast-provider'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { Baloo_Bhaijaan_2 } from 'next/font/google'

import './globals.css'

const baloo = Baloo_Bhaijaan_2({
   subsets: ['arabic', 'latin'],
   display: 'swap',
   variable: '--font-baloo',
})

const siteT = createTranslator({ locale: 'fa', messages, namespace: 'site' })

export const metadata = {
   title: {
      default: siteT('titleDefault'),
      template: siteT('titleTemplate'),
   },
   description: siteT('description'),
   keywords: [
      siteT('kwShop'),
      siteT('kwWomenAccessories'),
      siteT('kwJewelry'),
      siteT('kwWomenBags'),
      siteT('kwHairAccessories'),
   ],
   authors: [{ name: siteT('name'), url: config.url }],
   creator: siteT('name'),
   publisher: siteT('name'),
   metadataBase: new URL(config.url),
}

export default function RootLayout({
   children,
}: Readonly<{
   children: React.ReactNode
}>) {
   return (
      <html lang="fa" dir="rtl" suppressHydrationWarning>
         <body className={`${baloo.variable} font-sans antialiased`}>
            <NextIntlClientProvider locale="fa" messages={messages}>
               <ThemeProvider
                  attribute="class"
                  defaultTheme="light"
                  enableSystem={false}
               >
                  <ToastProvider />
                  <ModalProvider />
                  <CityProvider>{children}</CityProvider>
               </ThemeProvider>
            </NextIntlClientProvider>
         </body>
      </html>
   )
}
