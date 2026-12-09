'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import {
   Popover,
   PopoverContent,
   PopoverTrigger,
} from '@/components/ui/popover'
import { attributeErrorKey, readErrorCode } from '@/lib/admin/attribute-errors'
import messages from '@/message/fa.json'
import { CheckIcon, ChevronsUpDownIcon, SaveIcon } from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useMemo, useState } from 'react'
import { toast } from 'react-hot-toast'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminAttributes',
})

const nf = new Intl.NumberFormat('fa-IR')

export interface PickableCategory {
   id: string
   title: string
   /** Full path, so two «لوازم جانبی» in different branches are tellable apart. */
   path: string
}

/**
 * «دسته‌ها» on the attribute page — the same link, edited from the other end.
 *
 * The category form already owns the ordered list and the per-category
 * «الزامی» flag; this picker only answers «which categories offer this
 * attribute», so it adds and removes and leaves the order to the category
 * side, where the order is actually rendered. Two editors for the same row
 * is fine; two editors for the same *field* would let them disagree.
 *
 * With more than a dozen categories the list stops being scannable, so the
 * trigger opens a searchable popover with a bounded height rather than a
 * checkbox wall.
 */
export function AttributeCategoriesPicker({
   attributeId,
   categories,
   initial,
}: Readonly<{
   attributeId: string
   categories: PickableCategory[]
   initial: string[]
}>) {
   const [selected, setSelected] = useState<Set<string>>(new Set(initial))
   const [search, setSearch] = useState('')
   const [open, setOpen] = useState(false)
   const [saving, setSaving] = useState(false)

   const filtered = useMemo(() => {
      const needle = search.trim().toLowerCase()

      return needle
         ? categories.filter((category) =>
              category.path.toLowerCase().includes(needle)
           )
         : categories
   }, [categories, search])

   const toggle = (id: string) => {
      setSelected((current) => {
         const next = new Set(current)
         if (next.has(id)) next.delete(id)
         else next.add(id)

         return next
      })
   }

   const save = async () => {
      setSaving(true)
      try {
         const response = await fetch(
            `/api/admin/attributes/${attributeId}`,
            {
               method: 'PATCH',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify({ categoryIds: [...selected] }),
               cache: 'no-store',
            }
         )

         if (!response.ok) {
            const code = await readErrorCode(response)
            toast.error(t(attributeErrorKey(code)))

            return
         }

         toast.success(t('linksSavedToast'))
      } catch {
         toast.error(t('errGeneric'))
      } finally {
         setSaving(false)
      }
   }

   const countLabel =
      selected.size === 0
         ? t('attributeCategoriesEmpty')
         : t('categorySelectedCount', { count: nf.format(selected.size) })

   return (
      <section className="space-y-3 rounded-xl border border-border bg-card p-3.5 sm:p-4">
         <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground">
               {t('attributeCategoriesTitle')}
            </h2>
            <p className="text-2xs text-muted-foreground">
               {t('attributeCategoriesHint')}
            </p>
         </div>

         <div className="flex flex-wrap items-center gap-2">
            <Popover open={open} onOpenChange={setOpen}>
               <PopoverTrigger asChild>
                  <Button type="button" variant="outline" size="sm">
                     <ChevronsUpDownIcon
                        className="me-1.5 size-4"
                        aria-hidden="true"
                     />
                     {countLabel}
                  </Button>
               </PopoverTrigger>
               <PopoverContent className="w-80 p-2" align="start">
                  <Input
                     value={search}
                     placeholder={t('categorySearchPlaceholder')}
                     className="mb-2"
                     onChange={(event) => { setSearch(event.target.value); }}
                  />
                  {/* Bounded height so a long tree scrolls instead of pushing
                      the popover off the viewport. */}
                  <ul className="max-h-64 space-y-0.5 overflow-y-auto">
                     {filtered.map((category) => {
                        const isSelected = selected.has(category.id)

                        return (
                           <li key={category.id}>
                              <button
                                 type="button"
                                 aria-pressed={isSelected}
                                 className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-start text-xs hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                                 onClick={() => { toggle(category.id); }}
                              >
                                 <span
                                    className="grid size-4 shrink-0 place-items-center rounded-sm border border-border"
                                    aria-hidden="true"
                                 >
                                    {isSelected ? (
                                       <CheckIcon className="size-3" />
                                    ) : null}
                                 </span>
                                 <span className="min-w-0 truncate">
                                    {category.path}
                                 </span>
                              </button>
                           </li>
                        )
                     })}
                     {filtered.length === 0 ? (
                        <li className="px-2 py-3 text-center text-2xs text-muted-foreground">
                           {t('categoryNoResults')}
                        </li>
                     ) : null}
                  </ul>
               </PopoverContent>
            </Popover>

            <Button
               type="button"
               size="sm"
               disabled={saving}
               onClick={() => void save()}
            >
               <SaveIcon className="me-1.5 size-4" aria-hidden="true" />
               {t('linksSaveAction')}
            </Button>
         </div>

         <p className="text-2xs text-muted-foreground">
            {t('attributeCategoriesSeparateHint')}
         </p>
      </section>
   )
}
