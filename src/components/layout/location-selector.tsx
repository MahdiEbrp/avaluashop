'use client'

import { cn } from '@/lib/utils'
import { MapPinIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { AddressModal } from './address-modal'
import { useCity } from '@/state/City'

/** «ارسال به {city}» trigger shown in the desktop header. */
export function LocationSelector({
   className,
}: Readonly<{ className?: string }>) {
   const t = useTranslations('cityModal')
   const { city } = useCity()
   const [open, setOpen] = useState(false)

   return (
      <>
         <button
            type="button"
            onClick={() => {
               setOpen(true)
            }}
            aria-haspopup="dialog"
            aria-label={t('triggerAria', { city })}
            className={cn(
               'hidden h-10 items-center gap-1.5 rounded-xl px-2 text-[11px] font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground lg:inline-flex',
               className
            )}
         >
            <MapPinIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="flex flex-col items-start leading-4">
               <span className="text-[9px] text-muted-foreground">
                  {t('deliverTo')}
               </span>
               <span className="font-bold text-foreground">{city}</span>
            </span>
         </button>
         <AddressModal
            isOpen={open}
            onClose={() => {
               setOpen(false)
            }}
         />
      </>
   )
}
