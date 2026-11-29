'use client'

import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet'
import config from '@/config/site'
import { MenuIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useState } from 'react'

export function MobileNav() {
   const t = useTranslations('storeNav')
   const [open, setOpen] = useState(false)

   const links = [
      { title: t('home'), href: '/' },
      { title: t('shopAccessories'), href: '/products' },
      { title: t('about'), href: '/about' },
      { title: t('contact'), href: '/contact' },
      { title: t('faq'), href: '/faq' },
   ]

   return (
      <Sheet open={open} onOpenChange={setOpen}>
         <SheetTrigger asChild>
            <Button
               variant="outline"
               size="tile"
               className="me-2 shrink-0 md:hidden"
               aria-label={t('openMenu')}
            >
               <MenuIcon className="h-5 w-5" />
            </Button>
         </SheetTrigger>
         <SheetContent side="right" dir="rtl" className="w-[86vw] max-w-90">
            <div className="mb-6 text-right text-lg font-bold">
               {config.name}
            </div>
            <ScrollArea className="h-[calc(100vh-7rem)] pe-3">
               <nav className="flex flex-col gap-1 text-right">
                  {links.map((item) => (
                     <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => {
                           setOpen(false)
                        }}
                        className="rounded-xl px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                     >
                        {item.title}
                     </Link>
                  ))}
               </nav>
            </ScrollArea>
         </SheetContent>
      </Sheet>
   )
}
