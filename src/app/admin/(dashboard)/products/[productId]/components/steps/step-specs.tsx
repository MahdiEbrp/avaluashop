'use client'

import { Button } from '@/components/admin/ui/button'
import { Checkbox } from '@/components/admin/ui/checkbox'
import { Input } from '@/components/admin/ui/input'
import { Modal } from '@/components/admin/ui/modal'
import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import {
   ATTRIBUTE_TYPES,
   type AttributeTypeName,
   isOptionBasedAttribute,
   missingRequiredAttributeNames,
} from '@/lib/attributes'
import {
   type AdminAttributeDefinition,
   type AttributeDraft,
   type OptionAxisDraft,
   filledAttributeDefinitionIds,
} from '@/lib/product-wizard'
import { cn } from '@/lib/utils'
import {
   type VariantRowDraft,
   exceedsVariantCap,
   rebuildVariantRows,
   refreshVariantRowValues,
} from '@/lib/variants'
import { Plus, Trash, XIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type CSSProperties, useEffect, useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { toast } from 'react-hot-toast'

import type { ProductFormValues } from '../wizard-schema'

interface StepSpecsProps {
   form: UseFormReturn<ProductFormValues>
   disabled: boolean
}

const TYPE_LABEL_KEYS = {
   TEXT: 'typeText',
   NUMBER: 'typeNumber',
   BOOLEAN: 'typeBoolean',
   SINGLE_SELECT: 'typeSingleSelect',
   MULTI_SELECT: 'typeMultiSelect',
   COLOR: 'typeColor',
   DATE: 'typeDate',
} as const

interface FetchState {
   /** `<categoryIds>#<reloadKey>` — stale keys render as "loading" again. */
   key: string
   status: 'loading' | 'ready' | 'error'
   definitions: AdminAttributeDefinition[]
}

/** Empty string from a cleared number input means "no value", not zero. */
function numberOrUndefined(raw: string): number | undefined {
   return raw === '' ? undefined : Number(raw)
}

/** Definition flag OR a required link to one of the selected categories. */
function isDefinitionRequired(
   definition: AdminAttributeDefinition,
   categoryIds: string[]
): boolean {
   return (
      definition.isRequired ||
      definition.categories.some(
         (link) => categoryIds.includes(link.categoryId) && link.isRequired
      )
   )
}

/** Per-axis value counts — the structure signature of the axis list. */
function structureKeyOf(axes: readonly OptionAxisDraft[]): string {
   return axes.map((axis) => axis.values.length).join('x')
}

/* ------------------------------------------------------------------ *
 * Pure axis-list edits — module level so the JSX handlers stay shallow
 * (and the operations themselves stay unit-testable).
 * ------------------------------------------------------------------ */

function withAxisTitle(
   axes: readonly OptionAxisDraft[],
   axisIndex: number,
   title: string
): OptionAxisDraft[] {
   return axes.map((axis, index) =>
      index === axisIndex ? { ...axis, title } : axis
   )
}

function withoutAxis(
   axes: readonly OptionAxisDraft[],
   axisIndex: number
): OptionAxisDraft[] {
   return axes.filter((_, index) => index !== axisIndex)
}

function withAxisValue(
   axes: readonly OptionAxisDraft[],
   axisIndex: number,
   valueIndex: number,
   value: string
): OptionAxisDraft[] {
   return axes.map((axis, index) => {
      if (index !== axisIndex) return axis
      return {
         ...axis,
         values: axis.values.map((entry, entryIndex) =>
            entryIndex === valueIndex ? { ...entry, value } : entry
         ),
      }
   })
}

function withoutAxisValue(
   axes: readonly OptionAxisDraft[],
   axisIndex: number,
   valueIndex: number
): OptionAxisDraft[] {
   return axes.map((axis, index) => {
      if (index !== axisIndex) return axis
      return {
         ...axis,
         values: axis.values.filter(
            (_, entryIndex) => entryIndex !== valueIndex
         ),
      }
   })
}

function withAddedAxisValue(
   axes: readonly OptionAxisDraft[],
   axisIndex: number
): OptionAxisDraft[] {
   return axes.map((axis, index) =>
      index === axisIndex
         ? { ...axis, values: [...axis.values, { value: '' }] }
         : axis
   )
}

interface AttributeValueInputProps {
   definition: AdminAttributeDefinition
   draft: AttributeDraft | undefined
   disabled: boolean
   onPatch: (patch: Partial<AttributeDraft>) => void
}

/** One definition's value editor — the control follows the data type. */
function AttributeValueInput({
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

export function StepSpecs({ form, disabled }: Readonly<StepSpecsProps>) {
   const t = useTranslations('adminProducts')
   const commonT = useTranslations('common')
   const categoryIds = form.watch('categoryIds')
   const categoryKey = categoryIds.join(',')
   const [reloadKey, setReloadKey] = useState(0)
   const [fetchState, setFetchState] = useState<FetchState>({
      key: '',
      status: 'loading',
      definitions: [],
   })

   /* Quick-create attribute dialog state. */
   const [dialogOpen, setDialogOpen] = useState(false)
   const [name, setName] = useState('')
   const [type, setType] = useState<AttributeTypeName>('TEXT')
   const [unit, setUnit] = useState('')
   const [optionLabels, setOptionLabels] = useState<string[]>([''])
   const [isFilterable, setIsFilterable] = useState(false)
   const [isRequired, setIsRequired] = useState(false)
   const [creating, setCreating] = useState(false)

   useEffect(() => {
      if (!categoryKey) return
      const key = `${categoryKey}#${String(reloadKey)}`
      let cancelled = false
      fetch(
         `/api/admin/attributes?categoryIds=${encodeURIComponent(categoryKey)}`,
         { cache: 'no-store' }
      )
         .then(async (response) => {
            if (!response.ok) throw new Error('ATTRIBUTE_FETCH_FAILED')
            const data = (await response.json()) as AdminAttributeDefinition[]
            if (!cancelled) {
               setFetchState({ key, status: 'ready', definitions: data })
            }
         })
         .catch(() => {
            if (!cancelled) {
               setFetchState({ key, status: 'error', definitions: [] })
            }
         })
      return () => {
         cancelled = true
      }
   }, [categoryKey, reloadKey])

   const attributes = form.watch('attributes') ?? []
   const options = form.watch('options') ?? []
   const variants = form.watch('variants') ?? []

   const currentKey = `${categoryKey}#${String(reloadKey)}`
   const freshFetch = fetchState.key === currentKey ? fetchState : null
   const attrStatus = categoryKey ? (freshFetch?.status ?? 'loading') : 'idle'
   const definitions = freshFetch?.definitions ?? []

   /* ---------------------------------------------------------------- *
    * Attribute drafts
    * ---------------------------------------------------------------- */

   const patchDraft = (
      definitionId: string,
      patch: Partial<AttributeDraft>
   ) => {
      const existing = attributes.find(
         (draft) => draft.definitionId === definitionId
      )
      const merged = { ...(existing ?? { definitionId }), ...patch }
      const cleaned: AttributeDraft = { definitionId }
      const text = merged.text?.trim()
      if (text) cleaned.text = merged.text
      if (typeof merged.number === 'number' && Number.isFinite(merged.number)) {
         cleaned.number = merged.number
      }
      if (typeof merged.boolean === 'boolean') cleaned.boolean = merged.boolean
      if (merged.date) cleaned.date = merged.date
      if (merged.optionIds && merged.optionIds.length > 0) {
         cleaned.optionIds = merged.optionIds
      }
      const hasValue =
         cleaned.text !== undefined ||
         cleaned.number !== undefined ||
         cleaned.boolean !== undefined ||
         cleaned.date !== undefined ||
         (cleaned.optionIds?.length ?? 0) > 0

      if (!hasValue) {
         form.setValue(
            'attributes',
            attributes.filter((draft) => draft.definitionId !== definitionId),
            { shouldDirty: true }
         )
         return
      }
      form.setValue(
         'attributes',
         existing
            ? attributes.map((draft) =>
                 draft.definitionId === definitionId ? cleaned : draft
              )
            : [...attributes, cleaned],
         { shouldDirty: true }
      )
   }

   const missingRequired = missingRequiredAttributeNames(
      definitions,
      categoryIds,
      filledAttributeDefinitionIds(attributes)
   )

   /* ---------------------------------------------------------------- *
    * Variant axes & matrix
    * ---------------------------------------------------------------- */

   const setOptions = (next: OptionAxisDraft[]) => {
      const current = form.getValues('variants') ?? []
      const previousOptions = form.getValues('options') ?? []
      form.setValue('options', next, { shouldDirty: true })

      /* Check the cap BEFORE materialising the matrix. `rebuildVariantRows`
         allocates one row per combination, so asking "did that exceed the cap?"
         afterwards means the browser has already built the thing the cap
         exists to prevent — a 3-axis product with 50 values each is 125 000
         rows, and the tab stops responding before any warning appears.
         `countCombinations` multiplies and stops at the cap, so it is safe to
         ask first. */
      if (exceedsVariantCap(next)) {
         /* Keep whatever rows exist; the message below explains why they were
            not regenerated, and the axes stay visible so the admin can undo. */
         return
      }

      /* Same per-axis value counts → the cells kept their order, so a purely
         textual edit can refresh values in place and keep every override. */
      const rows =
         structureKeyOf(next) === structureKeyOf(previousOptions)
            ? refreshVariantRowValues(next, current)
            : rebuildVariantRows(next, current)
      form.setValue('variants', rows, { shouldDirty: true })
   }

   const patchVariant = (rowIndex: number, patch: Partial<VariantRowDraft>) => {
      form.setValue(
         'variants',
         variants.map((row, index) =>
            index === rowIndex ? { ...row, ...patch } : row
         ),
         { shouldDirty: true }
      )
   }

   const capExceeded = exceedsVariantCap(options)

   /* ---------------------------------------------------------------- *
    * Quick-create attribute dialog
    * ---------------------------------------------------------------- */

   const closeDialog = () => {
      setDialogOpen(false)
      setName('')
      setType('TEXT')
      setUnit('')
      setOptionLabels([''])
      setIsFilterable(false)
      setIsRequired(false)
   }

   const submitAttribute = async () => {
      const trimmedName = name.trim()
      /* v8 ignore next 1 -- the create button is disabled for short names
         and while a submit is in flight, so this guard never fires. */
      if (trimmedName.length < 2 || creating) return
      const labels = optionLabels.map((label) => label.trim()).filter(Boolean)
      setCreating(true)
      try {
         const response = await fetch('/api/admin/attributes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               name: trimmedName,
               type,
               ...(type === 'NUMBER' && unit.trim()
                  ? { unit: unit.trim() }
                  : {}),
               ...(isOptionBasedAttribute(type) && labels.length > 0
                  ? {
                       options: labels.map((label) => ({
                          label,
                          value: label,
                       })),
                    }
                  : {}),
               isFilterable,
               isRequired,
               categoryIds,
            }),
            cache: 'no-store',
         })
         if (!response.ok) {
            toast.error(commonT('genericError'))
            return
         }
         toast.success(t('attributeCreatedToast'))
         closeDialog()
         setReloadKey((key) => key + 1)
      } catch {
         toast.error(commonT('genericError'))
      } finally {
         setCreating(false)
      }
   }

   /* The matrix slot: cap warning → empty states → the editable table. */
   let matrixSlot: React.ReactNode
   if (capExceeded) {
      matrixSlot = (
         <p role="alert" className="text-sm text-destructive">
            {t('variantCapExceeded')}
         </p>
      )
   } else if (options.length === 0) {
      matrixSlot = (
         <p className="text-sm text-muted-foreground">{t('variantNoAxes')}</p>
      )
   } else if (variants.length === 0) {
      matrixSlot = (
         <p className="text-sm text-muted-foreground">
            {t('variantNoCombinations')}
         </p>
      )
   } else {
      matrixSlot = (
         <div className="overflow-x-auto">
            <table className="w-full text-sm">
               <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                     <th className="py-2 text-start font-medium">
                        {t('variantCombinationLabel')}
                     </th>
                     <th className="py-2 text-start font-medium">
                        {t('variantSkuLabel')}
                     </th>
                     <th className="py-2 text-start font-medium">
                        {t('variantPriceLabel')}
                     </th>
                     <th className="py-2 text-start font-medium">
                        {t('variantDiscountLabel')}
                     </th>
                     <th className="py-2 text-start font-medium">
                        {t('stockLabel')}
                     </th>
                     <th className="py-2 text-start font-medium">
                        {t('variantImageLabel')}
                     </th>
                     <th className="py-2 text-start font-medium">
                        {t('variantAvailableLabel')}
                     </th>
                  </tr>
               </thead>
               <tbody>
                  {variants.map((row, rowIndex) => (
                     <tr
                        key={rowIndex}
                        className="border-b border-border last:border-b-0"
                     >
                        <td className="py-2 font-medium">
                           {row.values.join(' / ') || '—'}
                        </td>
                        <td className="py-2">
                           <Input
                              aria-label={t('variantSkuLabel')}
                              disabled={disabled}
                              className="h-8 w-28 text-xs"
                              value={row.sku ?? ''}
                              onChange={(event) => {
                                 patchVariant(rowIndex, {
                                    sku: event.target.value,
                                 })
                              }}
                           />
                        </td>
                        <td className="py-2">
                           <Input
                              type="number"
                              aria-label={t('variantPriceLabel')}
                              disabled={disabled}
                              className="h-8 w-32 text-xs"
                              value={row.price ?? ''}
                              onChange={(event) => {
                                 patchVariant(rowIndex, {
                                    price: numberOrUndefined(
                                       event.target.value
                                    ),
                                 })
                              }}
                           />
                        </td>
                        <td className="py-2">
                           <Input
                              type="number"
                              aria-label={t('variantDiscountLabel')}
                              disabled={disabled}
                              className="h-8 w-28 text-xs"
                              value={row.discount ?? ''}
                              onChange={(event) => {
                                 patchVariant(rowIndex, {
                                    discount: numberOrUndefined(
                                       event.target.value
                                    ),
                                 })
                              }}
                           />
                        </td>
                        <td className="py-2">
                           <Input
                              type="number"
                              aria-label={t('stockLabel')}
                              disabled={disabled}
                              className="h-8 w-24 text-xs"
                              value={row.stock ?? ''}
                              onChange={(event) => {
                                 patchVariant(rowIndex, {
                                    stock: numberOrUndefined(
                                       event.target.value
                                    ),
                                 })
                              }}
                           />
                        </td>
                        <td className="py-2">
                           {/* Optional: an empty value means this combination
                              shows the product's own gallery. */}
                           <Input
                              type="url"
                              aria-label={t('variantImageLabel')}
                              disabled={disabled}
                              placeholder="https://"
                              className="h-8 w-40 text-xs"
                              value={row.image ?? ''}
                              onChange={(event) => {
                                 patchVariant(rowIndex, {
                                    image: event.target.value || null,
                                 })
                              }}
                           />
                        </td>
                        <td className="py-2">
                           <Checkbox
                              aria-label={t('variantAvailableLabel')}
                              disabled={disabled}
                              /* `!== false` keeps the optional field
                                 branch-free: undefined means available. */
                              checked={row.isAvailable !== false}
                              onCheckedChange={(checked) => {
                                 patchVariant(rowIndex, {
                                    isAvailable: checked === true,
                                 })
                              }}
                           />
                        </td>
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>
      )
   }

   return (
      <div className="space-y-6">
         <div>
            <h2 className="text-lg font-bold">{t('specsTitle')}</h2>
            <p className="text-sm text-muted-foreground">{t('specsHint')}</p>
         </div>

         {/* ---------------- Attributes ---------------- */}
         <section className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
               <h3 className="text-sm font-bold">{t('attributesTitle')}</h3>
               <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || categoryKey === ''}
                  onClick={() => {
                     setDialogOpen(true)
                  }}
               >
                  <Plus className="h-4 w-4" />
                  {t('quickCreateAttribute')}
               </Button>
            </div>

            {categoryKey === '' ? (
               <p className="text-sm text-muted-foreground">
                  {t('noCategoryHint')}
               </p>
            ) : null}
            {attrStatus === 'loading' ? (
               <p className="text-sm text-muted-foreground">
                  {t('attributesLoading')}
               </p>
            ) : null}
            {attrStatus === 'error' ? (
               <div className="flex items-center gap-2">
                  <p className="text-sm text-destructive">
                     {t('definitionsError')}
                  </p>
                  <Button
                     type="button"
                     variant="ghost"
                     size="sm"
                     onClick={() => {
                        setReloadKey((key) => key + 1)
                     }}
                  >
                     {commonT('retry')}
                  </Button>
               </div>
            ) : null}
            {attrStatus === 'ready' && definitions.length === 0 ? (
               <p className="text-sm text-muted-foreground">
                  {t('noDefinitionsHint')}
               </p>
            ) : null}

            {definitions.map((definition) => (
               <div
                  key={definition.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0"
               >
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                     {definition.name}
                     {isDefinitionRequired(definition, categoryIds) ? (
                        <span className="rounded-full bg-digikala-soft px-1.5 py-0.5 text-3xs text-digikala">
                           {t('requiredBadge')}
                        </span>
                     ) : null}
                  </span>
                  <AttributeValueInput
                     definition={definition}
                     draft={attributes.find(
                        (draft) => draft.definitionId === definition.id
                     )}
                     disabled={disabled}
                     onPatch={(patch) => {
                        patchDraft(definition.id, patch)
                     }}
                  />
               </div>
            ))}

            {missingRequired.length > 0 ? (
               <p role="alert" className="text-sm text-destructive">
                  {t('missingRequiredInline', {
                     names: missingRequired.join('، '),
                  })}
               </p>
            ) : null}
         </section>

         {/* ---------------- Variant axes & matrix ---------------- */}
         <section className="space-y-3 rounded-xl border border-border p-4">
            <div>
               <h3 className="text-sm font-bold">{t('variantsTitle')}</h3>
               <p className="text-sm text-muted-foreground">
                  {t('variantsHint')}
               </p>
            </div>

            {options.map((axis, axisIndex) => (
               <div
                  key={axisIndex}
                  className="space-y-2 rounded-lg border border-border p-3"
               >
                  <div className="flex items-center gap-2">
                     <Input
                        aria-label={t('axisTitlePlaceholder')}
                        disabled={disabled}
                        className="max-w-60"
                        placeholder={t('axisTitlePlaceholder')}
                        value={axis.title}
                        onChange={(event) => {
                           setOptions(
                              withAxisTitle(
                                 options,
                                 axisIndex,
                                 event.target.value
                              )
                           )
                        }}
                     />
                     <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={t('removeAxis')}
                        disabled={disabled}
                        onClick={() => {
                           setOptions(withoutAxis(options, axisIndex))
                        }}
                     >
                        <Trash className="h-4 w-4" />
                     </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                     {axis.values.map((value, valueIndex) => (
                        <span
                           key={valueIndex}
                           className="flex items-center gap-1 rounded-full border border-border py-0.5 pe-1 ps-2"
                        >
                           <Input
                              aria-label={t('axisValuePlaceholder')}
                              disabled={disabled}
                              className="h-6 w-24 border-none p-0 text-xs shadow-none focus-visible:ring-0"
                              value={value.value}
                              onChange={(event) => {
                                 setOptions(
                                    withAxisValue(
                                       options,
                                       axisIndex,
                                       valueIndex,
                                       event.target.value
                                    )
                                 )
                              }}
                           />
                           <button
                              type="button"
                              aria-label={t('removeAxisValue')}
                              disabled={disabled}
                              className="rounded-full p-0.5 text-muted-foreground transition hover:text-destructive"
                              onClick={() => {
                                 setOptions(
                                    withoutAxisValue(
                                       options,
                                       axisIndex,
                                       valueIndex
                                    )
                                 )
                              }}
                           >
                              <XIcon className="h-3.5 w-3.5" />
                           </button>
                        </span>
                     ))}
                     <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={disabled}
                        onClick={() => {
                           setOptions(withAddedAxisValue(options, axisIndex))
                        }}
                     >
                        {t('addAxisValue')}
                     </Button>
                  </div>
               </div>
            ))}

            <Button
               type="button"
               variant="outline"
               size="sm"
               disabled={disabled}
               onClick={() => {
                  setOptions([
                     ...options,
                     { title: '', values: [{ value: '' }] },
                  ])
               }}
            >
               <Plus className="h-4 w-4" />
               {t('addAxis')}
            </Button>

            {matrixSlot}
         </section>

         {/* ---------------- Quick-create attribute dialog ---------------- */}
         <Modal
            title={t('quickCreateAttribute')}
            description={t('quickCreateAttributeDesc')}
            isOpen={dialogOpen}
            onClose={closeDialog}
         >
            <div className="space-y-4">
               <div className="space-y-1.5">
                  <label
                     className="text-sm font-medium"
                     htmlFor="attribute-name"
                  >
                     {t('attributeNameLabel')}
                  </label>
                  <Input
                     id="attribute-name"
                     value={name}
                     disabled={creating}
                     placeholder={t('attributeNamePlaceholder')}
                     onChange={(event) => {
                        setName(event.target.value)
                     }}
                  />
               </div>

               <div className="space-y-1.5">
                  <span className="text-sm font-medium">
                     {t('attributeTypeLabel')}
                  </span>
                  <Select
                     disabled={creating}
                     value={type}
                     onValueChange={(next) => {
                        setType(next as AttributeTypeName)
                     }}
                  >
                     <SelectTrigger>
                        <SelectValue />
                     </SelectTrigger>
                     <SelectContent>
                        {ATTRIBUTE_TYPES.map((typeName) => (
                           <SelectItem key={typeName} value={typeName}>
                              {t(TYPE_LABEL_KEYS[typeName])}
                           </SelectItem>
                        ))}
                     </SelectContent>
                  </Select>
               </div>

               {type === 'NUMBER' ? (
                  <div className="space-y-1.5">
                     <label
                        className="text-sm font-medium"
                        htmlFor="attribute-unit"
                     >
                        {t('attributeUnitLabel')}
                     </label>
                     <Input
                        id="attribute-unit"
                        value={unit}
                        disabled={creating}
                        placeholder={t('attributeUnitPlaceholder')}
                        onChange={(event) => {
                           setUnit(event.target.value)
                        }}
                     />
                  </div>
               ) : null}

               {isOptionBasedAttribute(type) ? (
                  <div className="space-y-1.5">
                     <span className="text-sm font-medium">
                        {t('attributeOptionsLabel')}
                     </span>
                     {optionLabels.map((label, index) => (
                        <span key={index} className="flex items-center gap-2">
                           <Input
                              aria-label={t('optionLabelPlaceholder')}
                              value={label}
                              disabled={creating}
                              onChange={(event) => {
                                 setOptionLabels(
                                    optionLabels.map((entry, entryIndex) =>
                                       entryIndex === index
                                          ? event.target.value
                                          : entry
                                    )
                                 )
                              }}
                           />
                           <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={t('removeOption')}
                              disabled={creating}
                              onClick={() => {
                                 setOptionLabels(
                                    optionLabels.filter(
                                       (_, entryIndex) => entryIndex !== index
                                    )
                                 )
                              }}
                           >
                              <Trash className="h-4 w-4" />
                           </Button>
                        </span>
                     ))}
                     <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={creating}
                        onClick={() => {
                           setOptionLabels([...optionLabels, ''])
                        }}
                     >
                        <Plus className="h-4 w-4" />
                        {t('addOption')}
                     </Button>
                  </div>
               ) : null}

               <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                     <Checkbox
                        checked={isFilterable}
                        disabled={creating}
                        onCheckedChange={(checked) => {
                           setIsFilterable(checked === true)
                        }}
                     />
                     {t('attributeFilterableLabel')}
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                     <Checkbox
                        checked={isRequired}
                        disabled={creating}
                        onCheckedChange={(checked) => {
                           setIsRequired(checked === true)
                        }}
                     />
                     {t('attributeRequiredLabel')}
                  </label>
               </div>

               <div className="flex justify-end gap-2">
                  <Button
                     type="button"
                     variant="ghost"
                     disabled={creating}
                     onClick={closeDialog}
                  >
                     {commonT('cancel')}
                  </Button>
                  <Button
                     type="button"
                     disabled={creating || name.trim().length < 2}
                     onClick={() => {
                        void submitAttribute()
                     }}
                  >
                     {commonT('create')}
                  </Button>
               </div>
            </div>
         </Modal>
      </div>
   )
}
