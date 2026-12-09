'use client'

import { ConfirmDialog } from '@/components/admin/confirm-dialog'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import {
   Select,
   SelectContent,
   SelectItem,
   SelectTrigger,
   SelectValue,
} from '@/components/admin/ui/select'
import { attributeErrorKey, readErrorCode } from '@/lib/admin/attribute-errors'
import { hasOptions } from '@/lib/admin/attributes'
import { ATTRIBUTE_TYPES } from '@/lib/attributes'

import {
   deriveOptionValue,
   type OptionDraft,
   OptionEditor,
} from './option-editor'
import { Loader2Icon, SaveIcon, Trash2Icon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'react-hot-toast'

const nf = new Intl.NumberFormat('fa-IR')

const TYPE_KEYS = {
   TEXT: 'typeTEXT',
   NUMBER: 'typeNUMBER',
   BOOLEAN: 'typeBOOLEAN',
   SINGLE_SELECT: 'typeSINGLE_SELECT',
   MULTI_SELECT: 'typeMULTI_SELECT',
   COLOR: 'typeCOLOR',
   DATE: 'typeDATE',
} as const satisfies Record<string, string>

export interface AttributeFormValue {
   id: string | null
   name: string
   key: string
   type: string
   unit: string
   groupId: string | null
   isFilterable: boolean
   isRequired: boolean
   showOnProductPage: boolean
   isActive: boolean
   /** Number of product values already stored: locks the type, forces archive. */
   usage: number
   options: OptionDraft[]
}

interface AttributeFormProps {
   initialData: AttributeFormValue | null
   groups: { id: string; name: string }[]
}

function Checkbox({
   id,
   checked,
   onChange,
   label,
   hint,
   disabled,
}: Readonly<{
   id: string
   checked: boolean
   onChange: (next: boolean) => void
   label: string
   hint?: string
   disabled?: boolean
}>) {
   return (
      <label
         htmlFor={id}
         className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-border p-2.5"
      >
         <input
            id={id}
            type="checkbox"
            className="mt-0.5 size-4 accent-brand"
            checked={checked}
            disabled={disabled}
            onChange={(event) => { onChange(event.target.checked); }}
         />
         <span className="min-w-0">
            <span className="block text-xs font-medium text-foreground">
               {label}
            </span>
            {hint ? (
               <span className="mt-0.5 block text-2xs text-muted-foreground">
                  {hint}
               </span>
            ) : null}
         </span>
      </label>
   )
}

/**
 * Create/edit form for one attribute definition.
 *
 * Two rules shape it. The **key** is immutable once created — it is the
 * identifier the storefront and any export use — so the field exists only in
 * create mode. The **type** is immutable once values exist: stored values live
 * in type-specific columns and a change would strand them, so the select is
 * disabled and the reason is printed under it rather than discovered as a 409.
 */
export function AttributeForm({
   initialData,
   groups,
}: Readonly<AttributeFormProps>) {
   const t = useTranslations('adminAttributes')
   const router = useRouter()

   const [form, setForm] = useState<AttributeFormValue>(
      initialData ?? {
         id: null,
         name: '',
         key: '',
         type: 'TEXT',
         unit: '',
         groupId: null,
         isFilterable: false,
         isRequired: false,
         showOnProductPage: true,
         isActive: true,
         usage: 0,
         options: [],
      }
   )
   const [saving, setSaving] = useState(false)
   const [deleteOpen, setDeleteOpen] = useState(false)

   const isEdit = form.id !== null
   const typeLocked = form.usage > 0
   const showOptions = hasOptions(form.type)
   const showUnit = form.type === 'NUMBER'

   const patch = (values: Partial<AttributeFormValue>) => {
      setForm((current) => ({ ...current, ...values }))
   }

   const save = async () => {
      setSaving(true)
      try {
         const payload = {
            name: form.name,
            type: form.type,
            unit: showUnit ? form.unit || null : null,
            groupId: form.groupId,
            isFilterable: form.isFilterable,
            isRequired: form.isRequired,
            showOnProductPage: form.showOnProductPage,
         }

         const response = await fetch(
            isEdit
               ? `/api/admin/attributes/${String(form.id)}`
               : '/api/admin/attributes',
            {
               method: isEdit ? 'PATCH' : 'POST',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify(payload),
               cache: 'no-store',
            }
         )

         if (!response.ok) {
            const code = await readErrorCode(response)
            toast.error(t(attributeErrorKey(code)))

            return
         }

         const saved: { id: string } = await response.json()

         /* Options are their own endpoint: the create payload would accept
            them, but sending them here as well would make this one save two
            writes that can disagree. One list, one transaction. */
         if (showOptions) {
            const optionsResponse = await fetch(
               `/api/admin/attributes/${saved.id}/options`,
               {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                     options: form.options
                        .filter(
                           (option) =>
                              option.label.trim() && option.value.trim()
                        )
                        .map((option) => ({
                           id: option.id,
                           label: option.label.trim(),
                           value: option.value.trim(),
                           colorCode: option.colorCode,
                        })),
                  }),
                  cache: 'no-store',
               }
            )

            if (!optionsResponse.ok) {
               const code = await readErrorCode(optionsResponse)
               toast.error(t(attributeErrorKey(code)))

               return
            }
         }

         toast.success(isEdit ? t('updatedToast') : t('createdToast'))
         router.refresh()
         router.push('/admin/attributes')
      } catch {
         toast.error(t('errGeneric'))
      } finally {
         setSaving(false)
      }
   }

   const remove = async () => {
      setSaving(true)
      try {
         const response = await fetch(`/api/admin/attributes/${String(form.id)}`, {
            method: 'DELETE',
            cache: 'no-store',
         })

         if (!response.ok) {
            const code = await readErrorCode(response)
            toast.error(t(attributeErrorKey(code)))

            return
         }

         const body: { archived?: boolean } = await response.json()

         /* The API decides between deleting and archiving: an attribute that
            products reference is retired, not removed, so their spec tables
            keep their rows. Saying which one happened is the whole point of
            reading the body. */
         toast.success(body.archived ? t('archivedToast') : t('deletedToast'))
         router.refresh()
         router.push('/admin/attributes')
      } catch {
         toast.error(t('errGeneric'))
      } finally {
         setSaving(false)
      }
   }

   return (
      <div className="space-y-4">
         <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
            <div className="grid gap-3 sm:grid-cols-2">
               <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">
                     {t('nameLabel')}
                  </span>
                  <Input
                     value={form.name}
                     maxLength={100}
                     placeholder={t('namePlaceholder')}
                     onChange={(event) => { patch({ name: event.target.value }); }}
                  />
                  <span className="mt-1 block text-2xs text-muted-foreground">
                     {t('nameHint')}
                  </span>
               </label>

               <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">
                     {t('keyLabel')}
                  </span>
                  <Input
                     dir="ltr"
                     value={form.key}
                     maxLength={60}
                     disabled={isEdit}
                     placeholder={deriveOptionValue(form.name) || 'screen_size'}
                     onChange={(event) => { patch({ key: event.target.value }); }}
                  />
                  <span className="mt-1 block text-2xs text-muted-foreground">
                     {t('keyHint')}
                  </span>
               </label>

               <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">
                     {t('typeLabel')}
                  </span>
                  <Select
                     value={form.type}
                     disabled={typeLocked}
                     onValueChange={(value) => { patch({ type: value }); }}
                  >
                     <SelectTrigger>
                        <SelectValue />
                     </SelectTrigger>
                     <SelectContent>
                        {ATTRIBUTE_TYPES.map((type) => (
                           <SelectItem key={type} value={type}>
                              {t(TYPE_KEYS[type])}
                           </SelectItem>
                        ))}
                     </SelectContent>
                  </Select>
                  <span className="mt-1 block text-2xs text-muted-foreground">
                     {typeLocked
                        ? t('typeLockedHint', { count: nf.format(form.usage) })
                        : t('typeHint')}
                  </span>
               </label>

               <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">
                     {t('groupLabel')}
                  </span>
                  <Select
                     value={form.groupId ?? '__none__'}
                     onValueChange={(value) => { patch({ groupId: value === '__none__' ? null : value }); }
                     }
                  >
                     <SelectTrigger>
                        <SelectValue />
                     </SelectTrigger>
                     <SelectContent>
                        <SelectItem value="__none__">{t('groupNone')}</SelectItem>
                        {groups.map((group) => (
                           <SelectItem key={group.id} value={group.id}>
                              {group.name}
                           </SelectItem>
                        ))}
                     </SelectContent>
                  </Select>
                  <span className="mt-1 block text-2xs text-muted-foreground">
                     {t('groupHint')}
                  </span>
               </label>

               {showUnit ? (
                  <label className="block">
                     <span className="mb-1.5 block text-xs font-medium text-foreground">
                        {t('unitLabel')}
                     </span>
                     <Input
                        value={form.unit}
                        maxLength={30}
                        placeholder={t('unitPlaceholder')}
                        onChange={(event) => { patch({ unit: event.target.value }); }}
                     />
                     <span className="mt-1 block text-2xs text-muted-foreground">
                        {t('unitHint')}
                     </span>
                  </label>
               ) : null}
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-3">
               <Checkbox
                  id="attr-filterable"
                  checked={form.isFilterable}
                  onChange={(isFilterable) => { patch({ isFilterable }); }}
                  label={t('isFilterableLabel')}
               />
               <Checkbox
                  id="attr-required"
                  checked={form.isRequired}
                  onChange={(isRequired) => { patch({ isRequired }); }}
                  label={t('isRequiredLabel')}
               />
               <Checkbox
                  id="attr-visible"
                  checked={form.showOnProductPage}
                  onChange={(showOnProductPage) => { patch({ showOnProductPage }); }}
                  label={t('showOnProductPageLabel')}
               />
            </div>
         </div>

         {showOptions ? (
            <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
               <OptionEditor
                  options={form.options}
                  attributeType={form.type}
                  onChange={(options) => { patch({ options }); }}
               />
            </div>
         ) : null}

         <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
               <Button type="button" onClick={() => void save()} disabled={saving}>
                  {saving ? (
                     <Loader2Icon
                        className="me-2 size-4 animate-spin"
                        aria-hidden="true"
                     />
                  ) : (
                     <SaveIcon className="me-2 size-4" aria-hidden="true" />
                  )}
                  {isEdit ? t('saveAction') : t('createAction')}
               </Button>
               <Button
                  type="button"
                  variant="outline"
                  onClick={() => { router.push('/admin/attributes'); }}
               >
                  {t('backToAttributes')}
               </Button>
            </div>

            {isEdit ? (
               <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  onClick={() => { setDeleteOpen(true); }}
               >
                  <Trash2Icon className="me-2 size-4" aria-hidden="true" />
                  {t('actionsDelete')}
               </Button>
            ) : null}
         </div>

         <ConfirmDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title={t('deleteTitle')}
            description={
               form.usage > 0
                  ? t('deleteArchiveDescription', {
                       count: nf.format(form.usage),
                    })
                  : t('deleteDescription')
            }
            confirmLabel={t('actionsDelete')}
            onConfirm={() => void remove()}
            loading={saving}
         />
      </div>
   )
}
