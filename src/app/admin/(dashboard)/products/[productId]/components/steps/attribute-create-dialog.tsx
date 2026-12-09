'use client'

import { ColorPicker } from '@/components/admin/color-picker'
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
} from '@/lib/attributes'
import { Plus, Trash } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'react-hot-toast'

/* `as const` keeps the value type as the literal keys, which is what
   next-intl's typed `t` accepts — a plain `Record<…, string>` widens them and
   the call stops type-checking. */
const TYPE_LABEL_KEYS = {
   TEXT: 'typeText',
   NUMBER: 'typeNumber',
   BOOLEAN: 'typeBoolean',
   SINGLE_SELECT: 'typeSingleSelect',
   MULTI_SELECT: 'typeMultiSelect',
   COLOR: 'typeColor',
   DATE: 'typeDate',
} as const satisfies Record<AttributeTypeName, string>

/**
 * One row of the option editor: the label, its colour (only for a COLOR
 * attribute) and the remove button.
 */
function OptionRow({
   option,
   index,
   showColor,
   disabled,
   setOptions,
}: Readonly<{
   option: { label: string; color: string }
   index: number
   showColor: boolean
   disabled: boolean
   setOptions: React.Dispatch<
      React.SetStateAction<{ label: string; color: string }[]>
   >
}>) {
   const t = useTranslations('adminProducts')

   /* Every write is a functional update: the picker fires `onChange` and
      `onPickName` in the same click, so mapping over a captured snapshot let
      the second call throw away the first one's colour. */
   const patch = (values: Partial<{ label: string; color: string }>) => {
      setOptions((previous) =>
         previous.map((entry, entryIndex) =>
            entryIndex === index ? { ...entry, ...values } : entry
         )
      )
   }

   return (
      <div className="space-y-2 rounded-sm border border-border p-2">
         <span className="flex items-center gap-2">
            <Input
               aria-label={t('optionLabelPlaceholder')}
               value={option.label}
               disabled={disabled}
               onChange={(event) => {
                  patch({ label: event.target.value })
               }}
            />
            <Button
               type="button"
               variant="ghost"
               size="sm"
               aria-label={t('removeOption')}
               disabled={disabled}
               onClick={() => {
                  setOptions((previous) =>
                     previous.filter((_, entryIndex) => entryIndex !== index)
                  )
               }}
            >
               <Trash className="h-4 w-4" />
            </Button>
         </span>
         {showColor ? (
            <ColorPicker
               value={option.color}
               disabled={disabled}
               onChange={(hex) => {
                  patch({ color: hex })
               }}
               onPickName={(name) => {
                  /* Picking «قرمز» on an empty row fills the label too — the
                     common case is naming the option after its colour. */
                  setOptions((previous) =>
                     previous.map((entry, entryIndex) =>
                        entryIndex === index && entry.label.trim().length === 0
                           ? { ...entry, label: name }
                           : entry
                     )
                  )
               }}
            />
         ) : null}
      </div>
   )
}

/**
 * The POST body for a new attribute definition.
 *
 * A unit only belongs to NUMBER, options only to the option-based types, and a
 * colour only to COLOR — the API rejects the other combinations, so the shape
 * is built here rather than left to a pile of spreads in the handler.
 */
export function buildAttributeBody(input: {
   name: string
   type: AttributeTypeName
   unit: string
   options: { label: string; color: string }[]
   isFilterable: boolean
   isRequired: boolean
   categoryIds: string[]
}) {
   const named = input.options.filter((option) => option.label.trim().length > 0)
   const optionInputs =
      isOptionBasedAttribute(input.type) && named.length > 0
         ? named.map((option) => ({
              label: option.label.trim(),
              value: option.label.trim(),
              ...(input.type === 'COLOR' && option.color
                 ? { colorCode: option.color }
                 : {}),
           }))
         : undefined

   return {
      name: input.name,
      type: input.type,
      ...(input.type === 'NUMBER' && input.unit.trim()
         ? { unit: input.unit.trim() }
         : {}),
      ...(optionInputs ? { options: optionInputs } : {}),
      isFilterable: input.isFilterable,
      isRequired: input.isRequired,
      categoryIds: input.categoryIds,
   }
}

/**
 * The wizard's "attribute not in the list? create it" dialog.
 *
 * It owns the whole draft — name, type, unit, options with their colours — so
 * the specs step only has to say "tell me when a definition was created".
 */
export function AttributeCreateDialog({
   open,
   onClose,
   categoryIds,
   onCreated,
}: Readonly<{
   open: boolean
   onClose: () => void
   categoryIds: string[]
   onCreated: () => void
}>) {
   const t = useTranslations('adminProducts')
   const commonT = useTranslations('common')

   const [name, setName] = useState('')
   const [type, setType] = useState<AttributeTypeName>('TEXT')
   const [unit, setUnit] = useState('')
   const [optionLabels, setOptionLabels] = useState<
      { label: string; color: string }[]
   >([{ label: '', color: '' }])
   const [isFilterable, setIsFilterable] = useState(false)
   const [isRequired, setIsRequired] = useState(false)
   const [creating, setCreating] = useState(false)

   const close = () => {
      onClose()
      setName('')
      setType('TEXT')
      setUnit('')
      setOptionLabels([{ label: '', color: '' }])
      setIsFilterable(false)
      setIsRequired(false)
   }

   const submit = async () => {
      const trimmedName = name.trim()
      /* v8 ignore next 1 -- the create button is disabled for short names and
         while a submit is in flight, so this guard never fires. */
      if (trimmedName.length < 2 || creating) return
      setCreating(true)
      try {
         const response = await fetch('/api/admin/attributes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
               buildAttributeBody({
                  name: trimmedName,
                  type,
                  unit,
                  options: optionLabels,
                  isFilterable,
                  isRequired,
                  categoryIds,
               })
            ),
            cache: 'no-store',
         })
         if (!response.ok) {
            toast.error(commonT('genericError'))
            return
         }
         toast.success(t('attributeCreatedToast'))
         close()
         onCreated()
      } catch {
         toast.error(commonT('genericError'))
      } finally {
         setCreating(false)
      }
   }

   return (
      <Modal
         title={t('quickCreateAttribute')}
      description={t('quickCreateAttributeDesc')}
      isOpen={open}
      onClose={close}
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
               {type === 'COLOR' ? (
                  <p className="text-muted-foreground text-xs">
                     {t('colorOptionHint')}
                  </p>
               ) : null}
               {optionLabels.map((option, index) => (
                  <OptionRow
                     key={index}
                     option={option}
                     index={index}
                     showColor={type === 'COLOR'}
                     disabled={creating}
                     setOptions={setOptionLabels}
                  />
               ))}
               <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={creating}
                  onClick={() => {
                     setOptionLabels([
                        ...optionLabels,
                        { label: '', color: '' },
                     ])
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
               onClick={close}
            >
               {commonT('cancel')}
            </Button>
            <Button
               type="button"
               disabled={creating || name.trim().length < 2}
               onClick={() => {
                  void submit()
               }}
            >
               {commonT('create')}
            </Button>
         </div>
      </div>
      </Modal>
   )
}
