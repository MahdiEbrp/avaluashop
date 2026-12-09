'use client'

import { ColorPicker } from '@/components/admin/color-picker'
import { ConfirmDialog } from '@/components/admin/confirm-dialog'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { supportsOptionColor } from '@/lib/admin/attributes'
import messages from '@/message/fa.json'
import {
   ArrowDownIcon,
   ArrowUpIcon,
   GripVerticalIcon,
   PlusIcon,
   Trash2Icon,
} from 'lucide-react'
import { createTranslator } from 'next-intl'
import { useId } from 'react'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminAttributes',
})

const nf = new Intl.NumberFormat('fa-IR')

/** One row of the option list, as the editor holds it. */
export interface OptionDraft {
   /** `null` for an option that does not exist on the server yet. */
   id: string | null
   label: string
   value: string
   colorCode: string | null
   /** How many product values point at it; a non-zero count blocks deletion. */
   usage: number
}

/** ASCII letters, digits and the underscore, one character at a time. */
const OPTION_VALUE_CHAR = /^[a-z\d_]$/

export const emptyOption = (): OptionDraft => ({
   id: null,
   label: '',
   value: '',
   colorCode: null,
   usage: 0,
})

/**
 * Turn a label into a stable machine value, matching `normalizeAttributeKey`'s
 * rules: lowercase Latin, digits and underscores. A Persian label has no
 * ASCII letters, so the caller gets an empty string and the field is simply
 * left for the operator to fill — inventing a transliteration would produce
 * surprise values that differ between two runs.
 */
export function deriveOptionValue(label: string): string {
   /* A character fold and a split, with no regular expression at all. This
      runs on every keystroke in a controlled input, and the obvious
      `[^a-z0-9_]+` rewrite was flagged for super-linear backtracking on a
      long run of rejected characters — which is exactly what a Persian name
      is. `split('_').filter(Boolean)` collapses runs and trims both edges in
      one pass. */
   /* `for…of` walks code points, so a surrogate pair is one character and is
      replaced by a single underscore — spreading a string into an array
      splits it into UTF-16 units and can produce two. */
   let folded = ''
   for (const char of label.trim().toLowerCase()) {
      folded += OPTION_VALUE_CHAR.test(char) ? char : '_'
   }

   return folded.split('_').filter(Boolean).join('_').slice(0, 100)
}

interface OptionEditorProps {
   options: OptionDraft[]
   onChange: (next: OptionDraft[]) => void
   /** Drives whether the colour column shows at all. */
   attributeType: string
   /** Options are read-only once the attribute is archived. */
   disabled?: boolean
}

/**
 * The ordered list of permitted values for a SELECT/COLOR attribute.
 *
 * Reordering is two buttons rather than drag-and-drop: the row is the whole
 * admin panel, and a drag handle that only works with a mouse is not an
 * order control for keyboard users. The grip icon stays as an affordance for
 * the visual order; the buttons are what actually move the item, and they
 * carry the item's position in their accessible name so a screen reader can
 * tell «بالا بردن مقدار ۲» from «بالا بردن مقدار ۵».
 */
export function OptionEditor({
   options,
   onChange,
   attributeType,
   disabled = false,
}: Readonly<OptionEditorProps>) {
   const showColor = supportsOptionColor(attributeType)
   const baseId = useId()

   const update = (index: number, patch: Partial<OptionDraft>) => {
      onChange(
         options.map((option, position) =>
            position === index ? { ...option, ...patch } : option
         )
      )
   }

   const move = (index: number, direction: -1 | 1) => {
      const target = index + direction
      /* v8 ignore next -- the buttons are disabled at the edges; the guard is defensive */
      if (target < 0 || target >= options.length) return

      const next = [...options]
      const [moved] = next.splice(index, 1)
      next.splice(target, 0, moved)
      onChange(next)
   }

   const remove = (index: number) => {
      onChange(options.filter((_, position) => position !== index))
   }

   return (
      <div className="space-y-3">
         <div className="space-y-1">
            <p className="text-xs font-medium text-foreground">
               {t('optionsLabel')}
            </p>
            <p className="text-2xs text-muted-foreground">
               {t('optionsHint')}
            </p>
         </div>

         {options.length === 0 ? (
            <p className="rounded-sm border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
               {t('optionEmpty')}
            </p>
         ) : (
            <ul className="space-y-2">
               {options.map((option, index) => {
                  const labelId = `${baseId}-label-${String(index)}`
                  const valueId = `${baseId}-value-${String(index)}`
                  const position = nf.format(index + 1)

                  return (
                     <li
                        key={option.id ?? `new-${String(index)}`}
                        className="rounded-sm border border-border bg-card p-2.5"
                     >
                        <div className="flex items-start gap-2">
                           <GripVerticalIcon
                              className="mt-2 size-4 shrink-0 text-muted-foreground/60"
                              aria-hidden="true"
                           />
                           <div className="grid flex-1 gap-2 sm:grid-cols-2">
                              <div>
                                 <label
                                    htmlFor={labelId}
                                    className="mb-1 block text-2xs font-medium text-muted-foreground"
                                 >
                                    {t('optionLabel')}
                                 </label>
                                 <Input
                                    id={labelId}
                                    value={option.label}
                                    disabled={disabled}
                                    maxLength={100}
                                    onChange={(event) => {
                                       const label = event.target.value
                                       /* Derive while the value is still the
                                          one derived from the previous label.
                                          Testing `value.length === 0` stopped
                                          after the first keystroke: «Navy»
                                          derived «n», which then looked like a
                                          hand-typed value and froze. */
                                       const isAutoValue =
                                          option.value ===
                                          deriveOptionValue(option.label)
                                       update(index, {
                                          label,
                                          value: isAutoValue
                                             ? deriveOptionValue(label)
                                             : option.value,
                                       })
                                    }}
                                 />
                              </div>
                              <div>
                                 <label
                                    htmlFor={valueId}
                                    className="mb-1 block text-2xs font-medium text-muted-foreground"
                                 >
                                    {t('optionValue')}
                                 </label>
                                 <Input
                                    id={valueId}
                                    dir="ltr"
                                    value={option.value}
                                    disabled={disabled}
                                    maxLength={100}
                                    onChange={(event) => { update(index, {
                                          value: event.target.value,
                                       }); }
                                    }
                                 />
                              </div>
                           </div>

                           <div className="flex shrink-0 items-center gap-0.5">
                              <Button
                                 type="button"
                                 size="icon"
                                 variant="ghost"
                                 disabled={disabled || index === 0}
                                 aria-label={`${t('optionMoveUp')} ${position}`}
                                 onClick={() => { move(index, -1); }}
                              >
                                 <ArrowUpIcon className="size-4" aria-hidden="true" />
                              </Button>
                              <Button
                                 type="button"
                                 size="icon"
                                 variant="ghost"
                                 disabled={disabled || index === options.length - 1}
                                 aria-label={`${t('optionMoveDown')} ${position}`}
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
                                 aria-label={`${t('optionRemove')} ${position}`}
                                 onClick={() => { remove(index); }}
                              >
                                 <Trash2Icon className="size-4" aria-hidden="true" />
                              </Button>
                           </div>
                        </div>

                        {option.usage > 0 ? (
                           <p className="mt-1.5 text-2xs text-tone-warning-text">
                              {t('optionInUseHint', {
                                 count: nf.format(option.usage),
                              })}
                           </p>
                        ) : null}

                        {showColor ? (
                           <div className="mt-2">
                              <p className="mb-1 text-2xs font-medium text-muted-foreground">
                                 {t('optionColor')}
                              </p>
                              <ColorPicker
                                 value={option.colorCode ?? ''}
                                 disabled={disabled}
                                 onChange={(hex: string) => { update(index, { colorCode: hex || null }); }
                                 }
                              />
                           </div>
                        ) : null}
                     </li>
                  )
               })}
            </ul>
         )}

         <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => { onChange([...options, emptyOption()]); }}
         >
            <PlusIcon className="me-1.5 size-4" aria-hidden="true" />
            {t('optionAdd')}
         </Button>
      </div>
   )
}

interface OptionDeleteGuardProps {
   open: boolean
   onOpenChange: (open: boolean) => void
   usage: number
   onConfirm: () => void
   loading?: boolean
}

/**
 * Confirmation before dropping an option that products already use.
 *
 * Shown only for a used option: the API refuses that delete with a 409, so
 * asking first is the difference between «this cannot be deleted» arriving as
 * a dialog and arriving as a red toast after a click that looked harmless.
 */
export function OptionDeleteGuard({
   open,
   onOpenChange,
   usage,
   onConfirm,
   loading = false,
}: Readonly<OptionDeleteGuardProps>) {
   return (
      <ConfirmDialog
         open={open}
         onOpenChange={onOpenChange}
         title={t('optionRemove')}
         description={t('optionInUseHint', {
            count: nf.format(usage),
         })}
         confirmLabel={t('optionRemove')}
         onConfirm={onConfirm}
         loading={loading}
      />
   )
}
