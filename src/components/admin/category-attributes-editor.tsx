'use client'

import { Button } from '@/components/admin/ui/button'
import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import { attributeErrorKey, readErrorCode } from '@/lib/admin/attribute-errors'
import messages from '@/message/fa.json'
import {
   ArrowDownIcon,
   ArrowUpIcon,
   PlusIcon,
   SaveIcon,
   Trash2Icon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useMemo, useState } from 'react'
import { toast } from 'react-hot-toast'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminAttributes',
})

const nf = new Intl.NumberFormat('fa-IR')

export interface LinkableAttribute {
   id: string
   name: string
   type: string
   groupName: string | null
}

export interface CategoryAttributeLink {
   attributeId: string
   isRequired: boolean
}

interface CategoryAttributesEditorProps {
   categoryId: string | null
   /** Every active definition, for the «افزودن ویژگی» picker. */
   available: LinkableAttribute[]
   /** Links already saved for this category. */
   initial: CategoryAttributeLink[]
   /**
    * A category that does not exist yet has nothing to link to. The editor
    * then explains that the links can be set after the first save, instead of
    * offering a picker whose writes would fail.
    */
   disabled?: boolean
}

/**
 * «ویژگی‌های این دسته» — the ordered list of attributes a product in this
 * category is asked to fill.
 *
 * Order is meaningful: it is the order the fields appear in the wizard, so it
 * is the order the operator thinks in. Reordering is two buttons for the same
 * reason as the option editor — a drag handle is not an order control for
 * keyboard users.
 *
 * The list saves as one `PUT` (whole list, one transaction). Linking a
 * category to an attribute never touches product values: unlinking only
 * removes the field from this category's form.
 */
export function CategoryAttributesEditor({
   categoryId,
   available,
   initial,
   disabled = false,
}: Readonly<CategoryAttributesEditorProps>) {
   const [links, setLinks] = useState<CategoryAttributeLink[]>(initial)
   const [picked, setPicked] = useState('')
   const [saving, setSaving] = useState(false)

   const byId = useMemo(
      () => new Map(available.map((attribute) => [attribute.id, attribute])),
      [available]
   )

   const linkedIds = new Set(links.map((link) => link.attributeId))
   const addable = available.filter((attribute) => !linkedIds.has(attribute.id))

   const add = () => {
      /* v8 ignore next -- the add button is disabled until something is picked */
      if (!picked) return
      setLinks((current) => [
         ...current,
         { attributeId: picked, isRequired: false },
      ])
      setPicked('')
   }

   const move = (index: number, direction: -1 | 1) => {
      const target = index + direction
      /* v8 ignore next -- the buttons are disabled at the edges; the guard is defensive */
      if (target < 0 || target >= links.length) return

      const next = [...links]
      const [moved] = next.splice(index, 1)
      next.splice(target, 0, moved)
      setLinks(next)
   }

   const remove = (index: number) => {
      setLinks((current) => current.filter((_, position) => position !== index))
   }

   const toggleRequired = (index: number) => {
      setLinks((current) =>
         current.map((link, position) =>
            position === index ? { ...link, isRequired: !link.isRequired } : link
         )
      )
   }

   const save = async () => {
      /* v8 ignore next -- the editor is only mounted for a saved category */
      if (!categoryId) return

      setSaving(true)
      try {
         const response = await fetch(
            `/api/admin/categories/${categoryId}/attributes`,
            {
               method: 'PUT',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify({
                  attributes: links.map((link, index) => ({
                     attributeId: link.attributeId,
                     isRequired: link.isRequired,
                     sortOrder: index,
                  })),
               }),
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

   return (
      <section className="space-y-3 rounded-xl border border-border bg-card p-3.5 sm:p-4">
         <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground">
               {t('categoryAttributesTitle')}
            </h2>
            <p className="text-2xs text-muted-foreground">
               {disabled
                  ? t('categoryAttributesNewHint')
                  : t('categoryAttributesHint')}
            </p>
         </div>

         {links.length === 0 ? (
            <p className="rounded-sm border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
               {t('categoryAttributesEmpty')}
            </p>
         ) : (
            <ul className="space-y-2">
               {links.map((link, index) => {
                  const attribute = byId.get(link.attributeId)
                  const position = nf.format(index + 1)

                  return (
                     <li
                        key={link.attributeId}
                        className="flex flex-wrap items-center gap-2 rounded-sm border border-border p-2"
                     >
                        <span className="min-w-0 flex-1">
                           <span className="block text-xs font-medium text-foreground">
                              {attribute?.name ?? link.attributeId}
                           </span>
                           {attribute?.groupName ? (
                              <span className="block text-2xs text-muted-foreground">
                                 {attribute.groupName}
                              </span>
                           ) : null}
                        </span>

                        <label className="flex items-center gap-1.5 text-2xs text-muted-foreground">
                           <input
                              type="checkbox"
                              className="size-3.5 accent-brand"
                              checked={link.isRequired}
                              disabled={disabled}
                              onChange={() => { toggleRequired(index); }}
                           />
                           {t('categoryRequiredShort')}
                        </label>

                        <div className="flex items-center gap-0.5">
                           <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={disabled || index === 0}
                              aria-label={`${t('optionMoveUp')} ${position}`}
                              onClick={() => { move(index, -1); }}
                           >
                              <ArrowUpIcon
                                 className="size-4"
                                 aria-hidden="true"
                              />
                           </Button>
                           <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={
                                 disabled || index === links.length - 1
                              }
                              aria-label={`${t('optionMoveDown')} ${position}`}
                              /* v8 ignore next -- disabled on the last row */
                              onClick={() => { move(index, 1); }}
                           >
                              <ArrowDownIcon
                                 className="size-4"
                                 aria-hidden="true"
                              />
                           </Button>
                           <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              disabled={disabled}
                              aria-label={`${t('linkRemove')} ${position}`}
                              onClick={() => { remove(index); }}
                           >
                              <Trash2Icon
                                 className="size-4"
                                 aria-hidden="true"
                              />
                           </Button>
                        </div>
                     </li>
                  )
               })}
            </ul>
         )}

         <div className="flex flex-wrap items-end gap-2">
            <Select
               value={picked}
               disabled={disabled || addable.length === 0}
               onValueChange={setPicked}
            >
               <SelectTrigger className="min-w-48">
                  <SelectValue placeholder={t('linkAddPlaceholder')} />
               </SelectTrigger>
               <SelectContent>
                  {addable.map((attribute) => (
                     <SelectItem key={attribute.id} value={attribute.id}>
                        {attribute.name}
                     </SelectItem>
                  ))}
               </SelectContent>
            </Select>
            <Button
               type="button"
               size="sm"
               variant="outline"
               disabled={disabled || !picked}
               onClick={add}
            >
               <PlusIcon className="me-1.5 size-4" aria-hidden="true" />
               {t('linkAdd')}
            </Button>
            <Button
               type="button"
               size="sm"
               disabled={disabled || saving}
               onClick={() => void save()}
            >
               <SaveIcon className="me-1.5 size-4" aria-hidden="true" />
               {t('linksSaveAction')}
            </Button>
         </div>
      </section>
   )
}
