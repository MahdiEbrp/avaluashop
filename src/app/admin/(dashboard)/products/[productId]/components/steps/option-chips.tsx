'use client'

import { Input } from '@/components/admin/ui/input'
import type { AdminAttributeDefinition } from '@/lib/product-wizard'
import { cn } from '@/lib/utils'
import { toAsciiDigits } from '@/lib/attribute-inputs'
import { useTranslations } from 'next-intl'
import { type CSSProperties, useMemo, useState } from 'react'

/** Above this many options a chip cloud stops being scannable. */
export const OPTION_SEARCH_THRESHOLD = 12

/**
 * Filters options by label, case- and diacritic-insensitively.
 *
 * Persian text has no case, but it does have the letter variants a keyboard
 * produces for the same sound — «ك» (Arabic kaf) and «ک» (Persian keheh) are
 * different code points that look identical, and a name pasted from Word will
 * have the Arabic ones. Folding them means a search for «کرم» finds «كرم».
 *
 * Digits fold too: a size list typed as «۱۲», «14» on a mixed layout would
 * otherwise be two different lists that only match one query each.
 */
const FOLD: Record<string, string> = {
   'ك': 'ک',
   'ي': 'ی',
   'ى': 'ی',
   'ۀ': 'ه',
   'ة': 'ه',
   'أ': 'ا',
   'إ': 'ا',
   'آ': 'ا',
   'ء': '',
   '\u200C': '', // zero-width non-joiner, which no one types on purpose
   '\u200F': '',
   '\u200E': '',
}

export function foldPersian(input: string): string {
   let out = ''

   for (const character of input) {
      out += FOLD[character] ?? character
   }

   return toAsciiDigits(out).toLowerCase().trim()
}

/** The options matching a search term; empty term keeps everything. */
export function filterOptions<T extends { label: string }>(
   options: T[],
   term: string
): T[] {
   const needle = foldPersian(term)

   if (needle === '') return options

   return options.filter((option) =>
      foldPersian(option.label).includes(needle)
   )
}

interface OptionChipsProps {
   definition: AdminAttributeDefinition
   selected: string[]
   disabled: boolean
   /** Return the whole new list — single- and multi-select differ here, not in the UI. */
   onSelect: (next: string[]) => void
}

/**
 * The option chips for one attribute, with a filter box once the list grows.
 *
 * A colour attribute on a shoe catalogue has forty values and the chips used
 * to run off the bottom of the panel. Search only appears past the threshold,
 * because a filter box above four chips is a worse four chips.
 */
export function OptionChips({
   definition,
   selected,
   disabled,
   onSelect,
}: Readonly<OptionChipsProps>) {
   const t = useTranslations('adminProducts')
   const [term, setTerm] = useState('')
   const wantsSearch = definition.options.length > OPTION_SEARCH_THRESHOLD
   const visible = useMemo(
      () => (wantsSearch ? filterOptions(definition.options, term) : definition.options),
      [definition.options, term, wantsSearch]
   )

   return (
      <div className="flex flex-col gap-2">
         {wantsSearch ? (
            <div className="flex items-center gap-2">
               <Input
                  type="search"
                  aria-label={t('optionSearchLabel', { name: definition.name })}
                  placeholder={t('optionSearchPlaceholder')}
                  disabled={disabled}
                  className="h-8 w-48 text-xs"
                  value={term}
                  onChange={(event) => {
                     setTerm(event.target.value)
                  }}
               />
               {/* Say how many survived the filter: a blank chip cloud with no
                   explanation reads as «this attribute has no options». */}
               <span className="text-xs text-muted-foreground tabular-nums">
                  {t('optionSearchCount', {
                     /* Persian digits, like every other count in the panel. */
                     shown: new Intl.NumberFormat('fa-IR').format(
                        visible.length
                     ),
                     total: new Intl.NumberFormat('fa-IR').format(
                        definition.options.length
                     ),
                  })}
               </span>
            </div>
         ) : null}

         <span className="flex flex-wrap items-center gap-1.5">
            {visible.map((option) => {
               const isSelected = selected.includes(option.id)

               return (
                  <button
                     key={option.id}
                     type="button"
                     aria-label={option.label}
                     aria-pressed={isSelected}
                     disabled={disabled}
                     className={cn(
                        'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition',
                        isSelected
                           ? 'border-digikala bg-digikala-soft text-digikala'
                           : 'border-border hover:border-digikala/50'
                     )}
                     onClick={() => {
                        /* Single-select replaced its own subtraction with
                           `toggleSingleOption`; multi toggles one id and keeps
                           the order they were picked in. */
                        if (definition.type === 'MULTI_SELECT') {
                           onSelect(
                              isSelected
                                 ? selected.filter((id) => id !== option.id)
                                 : [...selected, option.id]
                           )
                           return
                        }

                        onSelect(isSelected ? [] : [option.id])
                     }}
                  >
                     {option.colorCode ? (
                        <span
                           aria-hidden="true"
                           className="h-3 w-3 rounded-full bg-(--swatch) ring-1 ring-inset ring-black/10"
                           style={
                              { '--swatch': option.colorCode } as CSSProperties
                           }
                        />
                     ) : null}
                     {option.label}
                  </button>
               )
            })}
         </span>

         {visible.length === 0 ? (
            <p className="text-xs text-muted-foreground">
               {t('optionSearchEmpty')}
            </p>
         ) : null}
      </div>
   )
}
