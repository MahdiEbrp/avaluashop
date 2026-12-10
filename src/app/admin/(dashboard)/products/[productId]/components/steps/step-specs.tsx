'use client'

import { Button } from '@/components/admin/ui/button'
import { missingRequiredAttributeNames } from '@/lib/attributes'
import type {
   AdminAttributeDefinition,
   AttributeDraft,
   OptionAxisDraft,
} from '@/lib/product-wizard'
import { Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'

import { AttributeCreateDialog } from "./attribute-create-dialog"
import type { ProductFormValues } from '../wizard-schema'
import { AttributeValueInput } from './attribute-fields'
import { isDraftFilled, requiredProgress } from '@/lib/attribute-inputs'
import { draftsToSubmit, orphanDrafts } from '@/lib/orphan-attribute-drafts'
import { applyDraftPatch } from './lib/attribute-form-logic'

interface StepSpecsProps {
   form: UseFormReturn<ProductFormValues>
   disabled: boolean
}

interface FetchState {
   /** `<categoryIds>#<reloadKey>` — stale keys render as "loading" again. */
   key: string
   status: 'loading' | 'ready' | 'error'
   definitions: AdminAttributeDefinition[]
}

/**
 * The definition flag OR any required link that survived the API's
 * inheritance filter.
 *
 * The API only returns attributes that *apply* to the selected categories —
 * own links, inherited ones and globals — so a link whose `categoryId` is not
 * in the selection is inherited from an ancestor, and its `isRequired` still
 * counts. Testing `categoryIds.includes(...)` here would drop a requirement
 * the server gate enforces.
 */
function isDefinitionRequired(definition: AdminAttributeDefinition): boolean {
   return (
      definition.isRequired ||
      definition.categories.some((link) => link.isRequired)
   )
}

/**
 * The category a row came from, when it was not linked to the product's own
 * category — the «از دستهٔ …» badge.
 *
 * Returns `null` for a direct link and for a global: the first needs no
 * explanation, and a global was not inherited from any one category.
 */
function inheritedFrom(
   definition: AdminAttributeDefinition,
   categoryIds: string[]
): string | null {
   if (definition.isGlobal === true) return null
   if (definition.categories.length === 0) return null
   if (
      definition.categories.some((link) => categoryIds.includes(link.categoryId))
   ) {
      return null
   }

   return (
      definition.categoryLabels?.find(
         (link) => !categoryIds.includes(link.categoryId)
      )?.title ?? null
   )
}

/**
 * «مشخصات محصول» — the descriptive fields.
 *
 * Variants moved to their own step in the same change: an axis describes how
 * many SKUs exist, which is a different question from what the product *is*,
 * and mixing them meant an edit to one silently regenerated the other.
 */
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

   /* The dialog owns its own draft; this step only tracks whether it is up. */
   const [dialogOpen, setDialogOpen] = useState(false)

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

   const currentKey = `${categoryKey}#${String(reloadKey)}`
   const isStale = fetchState.key !== currentKey
   const attrStatus = isStale ? 'loading' : fetchState.status
   const definitions = isStale ? [] : fetchState.definitions
   const attributes = form.watch('attributes') ?? []
   /* The axes are read here only for the duplicate-name warning: an axis that
      repeats a spec attribute is a product whose buyer cannot tell «رنگ» the
      spec from «رنگ» the chooser. */
   const options = form.watch('options') ?? []

   const patchDraft = (definitionId: string, patch: Partial<AttributeDraft>) => {
      form.setValue(
         'attributes',
         applyDraftPatch(attributes, definitionId, patch),
         { shouldDirty: true }
      )
   }

   const missingRequired = missingRequiredAttributeNames(
      definitions.map((definition) => ({
         id: definition.id,
         name: definition.name,
         isRequired: isDefinitionRequired(definition),
         isActive: true,
         /* The API sends `categories` on every row, and the rows display
            below read it unguarded anyway, so the fallback only keeps this
            tally total for a shape the component cannot otherwise render. */
         /* v8 ignore next */
         categories: definition.categories ?? [],
      })),
      categoryIds,
      new Set(attributes.map((draft) => draft.definitionId)),
      {
         globalIds: definitions
            .filter((definition) => definition.isGlobal === true)
            .map((definition) => definition.id),
      }
   )

   /* A spec attribute whose name is also an axis name: the buyer would face
      two «رنگ» controls that mean different things. Reported here because
      this is the step that holds the fetched definitions — the variants step
      only has ids. */
   const clashingAxisName = [
      ...new Set(
         options
            .map((axis: OptionAxisDraft) => axis.title.trim())
            .filter((title) => title.length > 0)
            .filter((title) =>
               definitions.some((definition) => definition.name === title)
            )
      ),
   ][0]

   /* «۳ از ۵» over the *required* attributes, because those are the ones that
      block publishing; counting all eight told the admin nothing about whether
      they could move on. */
   const progress = requiredProgress(definitions, attributes)
   const nf = new Intl.NumberFormat('fa-IR')

   /**
    * Values left over from a category the admin moved away from.
    *
    * They used to vanish from the form but stay in `attributes[]`, so the next
    * save wrote a value for an attribute the product's own category says does
    * not apply — invisible here, visible on the storefront. Now they are named,
    * and the admin chooses whether to keep them.
    */
   const orphans = orphanDrafts(definitions, attributes)

   const keepOrphans = (keep: boolean) => {
      form.setValue(
         'attributes',
         draftsToSubmit(definitions, attributes, keep),
         { shouldDirty: true }
      )
   }

   return (
      <div className="space-y-6">
         <div>
            <h2 className="text-lg font-bold">{t('specsTitle')}</h2>
            <p className="text-sm text-muted-foreground">{t('specsHint')}</p>
            {progress.total > 0 ? (
               <p
                  className="mt-1 text-xs text-muted-foreground tabular-nums"
                  /* `polite`, not `assertive`: the tally changes on every
                     keystroke in a required field, and interrupting the screen
                     reader each time would make the form unusable. */
                  aria-live="polite"
               >
                  {t('requiredProgress', {
                     filled: nf.format(progress.filled),
                     total: nf.format(progress.total),
                  })}
               </p>
            ) : null}
            {orphans.length > 0 ? (
               <div
                  role="status"
                  className="mt-2 rounded-lg border border-tone-warning/40 bg-tone-warning/10 p-2 text-xs text-tone-warning-text"
               >
                  <p>
                     {t('orphanDraftsNotice', {
                        count: nf.format(orphans.length),
                     })}
                  </p>
                  <label className="mt-1 flex items-center gap-1.5">
                     <input
                        type="checkbox"
                        defaultChecked
                        disabled={disabled}
                        onChange={(event) => {
                           keepOrphans(event.target.checked)
                        }}
                     />
                     {t('orphanDraftsKeep')}
                  </label>
               </div>
            ) : null}

            {clashingAxisName ? (
               <p role="alert" className="mt-2 text-sm text-tone-warning-text">
                  {t('variantsDuplicateWithSpec', { name: clashingAxisName })}
               </p>
            ) : null}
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
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                     {definition.name}
                     {isDefinitionRequired(definition) ? (
                        <span className="rounded-full bg-digikala-soft px-1.5 py-0.5 text-xs text-digikala">
                           {t('requiredBadge')}
                        </span>
                     ) : null}
                     {/* A field that only applies through an ancestor would
                        otherwise look like it was added by mistake: it is not
                        in this category's own list, yet the server requires
                        it. Naming the category is the whole explanation. */}
                     {isDraftFilled(
                        attributes.find(
                           (draft) => draft.definitionId === definition.id
                        )
                     ) ? (
                        <span
                           className="text-xs text-digikala"
                           title={t('filledBadge')}
                        >
                           {/* Decorative: the row's own aria-label carries the
                              same fact, so a screen reader reading «✓» as
                              «check mark» adds nothing. */}
                           <span aria-hidden="true">✓</span>
                           <span className="sr-only">{t('filledBadge')}</span>
                        </span>
                     ) : null}
                     {inheritedFrom(definition, categoryIds) ? (
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                           {t('inheritedFromBadge', {
                              /* The condition above already proved this is
                                 a non-empty string; the fallback only keeps
                                 the template's type total. */
                              /* v8 ignore next */
                              category: inheritedFrom(definition, categoryIds) ?? '',
                           })}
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
         </section>)

         <AttributeCreateDialog
            open={dialogOpen}
            onClose={() => {
               setDialogOpen(false)
            }}
            categoryIds={categoryIds}
            onCreated={() => {
               setReloadKey((key) => key + 1)
            }}
         />
      </div>
   )
}
