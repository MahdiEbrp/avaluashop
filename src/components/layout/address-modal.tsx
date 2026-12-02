'use client'

import { cn } from '@/lib/utils'
import { Modal } from '@/components/ui/modal'
import { IRANIAN_CITIES, useCity } from '@/state/City'
import { CheckIcon, MapPinIcon, SearchIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

/**
 * City picker: a modal with a searchable grid of the served cities. Selection
 * persists through the global `CityProvider` (localStorage + context) so the
 * delivery estimate and the header stay in sync.
 */
export function AddressModal({
   isOpen,
   onClose,
   className,
}: Readonly<{
   isOpen: boolean
   onClose: () => void
   className?: string
}>) {
   const t = useTranslations('cityModal')
   const { city, setCity } = useCity()
   const [query, setQuery] = useState('')
   const [prevIsOpen, setPrevIsOpen] = useState(isOpen)

   /* Reset the filter each time the modal opens: adjust state during render
      (the sanctioned alternative to syncing state inside an effect). */
   if (prevIsOpen !== isOpen) {
      setPrevIsOpen(isOpen)
      if (isOpen) setQuery('')
   }

   const trimmed = query.trim()
   const filtered = trimmed
      ? IRANIAN_CITIES.filter((entry) => entry.includes(trimmed))
      : IRANIAN_CITIES

   return (
      <Modal
         isOpen={isOpen}
         onClose={onClose}
         title={t('title')}
         description={t('description')}
         className={className}
      >
         <div className="relative mb-3 flex h-11 items-center rounded-xl border border-border bg-secondary/60 focus-within:border-digikala">
            <SearchIcon
               className="ms-3 h-4 w-4 shrink-0 text-muted-foreground"
               aria-hidden="true"
            />
            <input
               type="text"
               value={query}
               onChange={(event) => {
                  setQuery(event.target.value)
               }}
               placeholder={t('searchPlaceholder')}
               aria-label={t('searchPlaceholder')}
               className="h-full w-full bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground"
            />
         </div>
         <div
            role="listbox"
            aria-label={t('listLabel')}
            className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3"
         >
            {filtered.length === 0 ? (
               <p className="col-span-full p-4 text-center text-xs text-muted-foreground">
                  {t('noMatch')}
               </p>
            ) : null}
            {filtered.map((entry) => {
               const selected = entry === city
               return (
                  <button
                     key={entry}
                     type="button"
                     role="option"
                     aria-selected={selected}
                     onClick={() => {
                        setCity(entry)
                        onClose()
                     }}
                     className={cn(
                        'flex items-center justify-between gap-1 rounded-xl border px-3 py-2.5 text-xs font-medium transition',
                        selected
                           ? 'border-digikala bg-digikala-soft text-digikala'
                           : 'border-border bg-card text-foreground hover:border-digikala/40'
                     )}
                  >
                     <span className="inline-flex items-center gap-1.5">
                        <MapPinIcon
                           className="h-3.5 w-3.5 shrink-0"
                           aria-hidden="true"
                        />
                        {entry}
                     </span>
                     {selected ? (
                        <CheckIcon className="h-4 w-4" aria-hidden="true" />
                     ) : null}
                  </button>
               )
            })}
         </div>
      </Modal>
   )
}
