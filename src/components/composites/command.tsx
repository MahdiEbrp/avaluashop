'use client'

import { Button } from '@/components/ui/button'
import {
   CommandDialog,
   CommandEmpty,
   CommandGroup,
   CommandInput,
   CommandItem,
   CommandList,
} from '@/components/ui/command'
import { SearchIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import * as React from 'react'

export function CommandMenu(
   props: Readonly<React.ComponentProps<typeof CommandDialog>>
) {
   const t = useTranslations('command')
   const navT = useTranslations('storeNav')
   const footerT = useTranslations('footer')
   const router = useRouter()
   const [open, setOpen] = React.useState(false)

   const pages = [
      { title: navT('home'), href: '/' },
      { title: navT('shopAccessories'), href: '/products' },
      { title: navT('about'), href: '/about' },
      { title: footerT('contactUs'), href: '/contact' },
      { title: navT('faq'), href: '/faq' },
   ]

   React.useEffect(() => {
      const down = (event: KeyboardEvent) => {
         if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            setOpen((current) => !current)
         }
      }
      document.addEventListener('keydown', down)
      return () => {
         document.removeEventListener('keydown', down)
      }
   }, [])

   return (
      <>
         <Button
            variant="search"
            aria-label={t('searchAria')}
            className="h-10 w-10 shrink-0 px-0 sm:w-40 sm:justify-start sm:gap-2 sm:px-3 lg:w-64"
            onClick={() => {
               setOpen(true)
            }}
            {...props}
         >
            <SearchIcon className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">{t('searchButton')}</span>
         </Button>
         <CommandDialog open={open} onOpenChange={setOpen}>
            <CommandInput dir="rtl" placeholder={t('inputPlaceholder')} />
            <CommandList dir="rtl">
               <CommandEmpty>{t('empty')}</CommandEmpty>
               <CommandGroup heading={t('groupHeading')}>
                  {pages.map((page) => (
                     <CommandItem
                        key={page.href}
                        value={page.title}
                        onSelect={() => {
                           setOpen(false)
                           router.push(page.href)
                        }}
                     >
                        {page.title}
                     </CommandItem>
                  ))}
               </CommandGroup>
            </CommandList>
         </CommandDialog>
      </>
   )
}
