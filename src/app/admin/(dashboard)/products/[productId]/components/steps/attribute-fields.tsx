'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { cn } from '@/lib/utils'
import type {
   AdminAttributeDefinition,
   AttributeDraft,
} from '@/lib/product-wizard'
import { useTranslations } from 'next-intl'
import type { CSSProperties } from 'react'

/** Empty string from a cleared number input means «no value», not zero. */
export function numberOrUndefined(raw: string): number | undefined {
   return raw === '' ? undefined : Number(raw)
}

/**
 * The control for one attribute value.
 *
 * Kept separate from the step that renders the list because the control grew
 * a branch per type — text, number with a unit, tri-state boolean, single and
 * multi select, colour, date — and the step's own job is ordering, required
 * badges and the fetch, not six switches.
 */

export interface AttributeValueInputProps {
   definition: AdminAttributeDefinition
   draft: AttributeDraft | undefined
   disabled: boolean
   onPatch: (patch: Partial<AttributeDraft>) => void
}

/** One definition's value editor — the control follows the data type. */
export function AttributeValueInput({
   definition,
   draft,
   disabled,
   onPatch,
}: Readonly<AttributeValueInputProps>) {
   const t = useTranslations('adminProducts')

   switch (definition.type) {
      case 'TEXT': {
         return (
            <Input
               aria-label={definition.name}
               disabled={disabled}
               value={draft?.text ?? ''}
               onChange={(event) => {
                  onPatch({ text: event.target.value })
               }}
            />
         )
      }
      case 'NUMBER': {
         return (
            <span className="flex items-center gap-2">
               <Input
                  type="number"
                  aria-label={definition.name}
                  disabled={disabled}
                  className="w-32"
                  value={draft?.number ?? ''}
                  onChange={(event) => {
                     onPatch({ number: numberOrUndefined(event.target.value) })
                  }}
               />
               {definition.unit ? (
                  <span className="text-xs text-muted-foreground">
                     {definition.unit}
                  </span>
               ) : null}
            </span>
         )
      }
      case 'BOOLEAN': {
         return (
            <span className="flex items-center gap-1">
               {[true, false].map((answer) => (
                  <Button
                     key={String(answer)}
                     type="button"
                     size="sm"
                     variant={draft?.boolean === answer ? 'default' : 'outline'}
                     aria-pressed={draft?.boolean === answer}
                     disabled={disabled}
                     onClick={() => {
                        onPatch({ boolean: answer })
                     }}
                  >
                     {answer ? t('yesLabel') : t('noLabel')}
                  </Button>
               ))}
            </span>
         )
      }
      case 'DATE': {
         return (
            <Input
               type="date"
               aria-label={definition.name}
               disabled={disabled}
               className="w-40"
               value={draft?.date ?? ''}
               onChange={(event) => {
                  onPatch({ date: event.target.value })
               }}
            />
         )
      }
      case 'SINGLE_SELECT':
      case 'COLOR': {
         return (
            <span className="flex flex-wrap items-center gap-1.5">
               {definition.options.map((option) => {
                  const selected = draft?.optionIds?.[0] === option.id
                  return (
                     <button
                        key={option.id}
                        type="button"
                        aria-label={option.label}
                        aria-pressed={selected}
                        disabled={disabled}
                        className={cn(
                           'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition',
                           selected
                              ? 'border-digikala bg-digikala-soft text-digikala'
                              : 'border-border hover:border-digikala/50'
                        )}
                        onClick={() => {
                           onPatch({ optionIds: [option.id] })
                        }}
                     >
                        {option.colorCode ? (
                           <span
                              aria-hidden="true"
                              className="h-3 w-3 rounded-full bg-(--swatch) ring-1 ring-inset ring-black/10"
                              style={
                                 {
                                    '--swatch': option.colorCode,
                                 } as CSSProperties
                              }
                           />
                        ) : null}
                        {option.label}
                     </button>
                  )
               })}
            </span>
         )
      }
      case 'MULTI_SELECT': {
         return (
            <span className="flex flex-wrap items-center gap-1.5">
               {definition.options.map((option) => {
                  const selected =
                     draft?.optionIds?.includes(option.id) ?? false
                  return (
                     <button
                        key={option.id}
                        type="button"
                        aria-label={option.label}
                        aria-pressed={selected}
                        disabled={disabled}
                        className={cn(
                           'rounded-full border px-2.5 py-1 text-xs transition',
                           selected
                              ? 'border-digikala bg-digikala-soft text-digikala'
                              : 'border-border hover:border-digikala/50'
                        )}
                        onClick={() => {
                           const current = draft?.optionIds ?? []
                           onPatch({
                              optionIds: selected
                                 ? current.filter((id) => id !== option.id)
                                 : [...current, option.id],
                           })
                        }}
                     >
                        {option.label}
                     </button>
                  )
               })}
            </span>
         )
      }
   }
}

/**
 * Merges one patch into the draft list, dropping values that no longer carry
 * anything — clearing the last value of a definition removes its draft rather
 * than leaving an empty row behind.
 *
 * Pure, and outside the component: the per-column validation below is most of
 * `StepSpecs`'s branching, and none of it needs React.
 */
