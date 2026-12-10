'use client'

import { ConfirmDialog } from '@/components/admin/confirm-dialog'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { ProductPreviewCard } from '@/components/admin/shared/product-preview-card'
import { ReadinessChecklist } from '@/components/admin/shared/readiness-checklist'
import { WizardStepper } from '@/components/admin/shared/wizard-stepper'
import { Button } from '@/components/admin/ui/button'
import { Form } from '@/components/admin/ui/form'
import type { Brand, Category } from '@/generated/prisma/client'
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes'
import {
   attributeDraftsFromRows,
   optionAxesFromOptions,
   toApiAttributeValues,
   toApiOptions,
   toApiVariants,
   variantRowsFromVariants,
} from '@/lib/product-wizard'
import type { ProductWizardData } from '@/types/prisma'
import { zodResolver } from '@hookform/resolvers/zod'
import { EllipsisVerticalIcon, Trash2Icon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useParams, useRouter } from 'next/navigation'
import * as React from 'react'
import {
   type FieldErrors,
   type Resolver,
   useForm,
   useWatch,
} from 'react-hook-form'
import { toast } from 'react-hot-toast'

import { StepBasic } from './steps/step-basic'
import { StepMedia } from './steps/step-media'
import { StepOrganization } from './steps/step-organization'
import { StepPricing } from './steps/step-pricing'
import { StepReview } from './steps/step-review'
import { StepSpecs } from './steps/step-specs'
import { StepVariants } from './steps/step-variants'
import {
   type ProductFormValues,
   type WizardStep,
   formSchema,
   splitKeywords,
   stepFields,
   wizardSteps,
} from './wizard-schema'

export function buildPayload(values: ProductFormValues, isAvailable: boolean) {
   /* The wizard is the single editor of the catalog relations: options and
      variants always travel (an empty list wipes them on PATCH — exactly
      what removing every axis in the UI means), and attribute values are
      replaced wholesale. `status` makes the draft/publish buttons real:
      POST defaults to PUBLISHED server-side, so it must always be explicit. */
   return {
      title: values.title.trim(),
      description: values.description ?? null,
      images: values.images,
      keywords: splitKeywords(values.keywords),
      price: values.price,
      discount: values.discount,
      stock: values.stock,
      categoryIds: values.categoryIds,
      brandId: values.brandId,
      isFeatured: Boolean(values.isFeatured),
      isFastDelivery: Boolean(values.isFastDelivery),
      isPhysical: values.isPhysical ?? true,
      isAvailable,
      status: isAvailable ? 'PUBLISHED' : 'DRAFT',
      attributeValues: toApiAttributeValues(values.attributes),
      options: toApiOptions(values.options),
      variants: toApiVariants(values.options, values.variants),
   }
}

const STEP_LABEL_KEYS = {
   basic: 'wizardStepBasic',
   media: 'wizardStepMedia',
   pricing: 'wizardStepPricing',
   organization: 'wizardStepOrg',
   specs: 'wizardStepSpecs',
   variants: 'wizardStepVariants',
   review: 'wizardStepReview',
} as const

const FORM_STEPS = wizardSteps.length

interface ProductFormProps {
   initialData: ProductWizardData | null
   categories: Category[]
   brands: Brand[]
}

/**
 * The step body for everything except `review`.
 *
 * A lookup keeps the main component's conditional count down: it was already
 * at the complexity ceiling, and the two new steps pushed it over. `review`
 * is handled at the call site because it needs `jumpTo`.
 */
function StepBody({
   step,
   form,
   categories,
   brands,
   loading,
   onCategoryCreated,
}: Readonly<{
   step: Exclude<WizardStep, 'review'>
   form: ReturnType<typeof useForm<ProductFormValues>>
   categories: ProductFormProps['categories']
   brands: ProductFormProps['brands']
   loading: boolean
   onCategoryCreated: () => void
}>) {
   switch (step) {
      case 'media': {
         return <StepMedia form={form} disabled={loading} />
      }
      case 'pricing': {
         return <StepPricing form={form} disabled={loading} />
      }
      case 'organization': {
         return (
            <StepOrganization
               form={form}
               categories={categories}
               disabled={loading}
               onCategoryCreated={onCategoryCreated}
            />
         )
      }
      case 'specs': {
         return <StepSpecs form={form} disabled={loading} />
      }
      case 'variants': {
         return <StepVariants form={form} disabled={loading} />
      }
      default: {
         /* The brand quick-add refreshes the whole route; `onCategoryCreated`
            is the same callback under the name the step uses. */
         return (
            <StepBasic
               form={form}
               brands={brands}
               disabled={loading}
               onBrandCreated={onCategoryCreated}
            />
         )
      }
   }
}

export const ProductForm: React.FC<ProductFormProps> = ({
   initialData,
   categories,
   brands,
}) => {
   const t = useTranslations('adminProducts')
   const commonT = useTranslations('common')
   const params = useParams()
   const router = useRouter()

   const [deleteOpen, setDeleteOpen] = React.useState(false)
   const [menuOpen, setMenuOpen] = React.useState(false)
   const [loading, setLoading] = React.useState(false)
   const [stepIndex, setStepIndex] = React.useState(0)
   /** Highest step the user has legitimately reached; gates forward jumps. */
   const [furthest, setFurthest] = React.useState(0)

   const menuRef = React.useRef<HTMLDivElement>(null)

   const title = initialData ? t('editTitle') : t('createTitle')
   const description = initialData ? t('editDesc') : t('createDesc')
   const step = wizardSteps[stepIndex]
   const isLastStep = step === 'review'

   const defaultValues: ProductFormValues = React.useMemo(
      () =>
         initialData
            ? {
                 title: initialData.title,
                 description: initialData.description ?? '',
                 keywords: (initialData.keywords ?? []).join(', '),
                 images: initialData.images,
                 price: initialData.price,
                 discount: initialData.discount,
                 stock: initialData.stock,
                 categoryIds: initialData.categories.map(
                    (category) => category.id
                 ),
                 brandId: initialData.brandId,
                 isFeatured: initialData.isFeatured,
                 isFastDelivery: initialData.isFastDelivery,
                 isPhysical: initialData.isPhysical,
                 attributes: attributeDraftsFromRows(
                    initialData.attributeValues
                 ),
                 options: optionAxesFromOptions(initialData.options),
                 variants: variantRowsFromVariants(
                    initialData.options,
                    initialData.variants
                 ),
              }
            : {
                 title: '',
                 description: '',
                 keywords: '',
                 images: [],
                 price: 0,
                 discount: 0,
                 stock: 0,
                 categoryIds: [],
                 brandId: '',
                 isFeatured: false,
                 isFastDelivery: false,
                 isPhysical: true,
                 attributes: [],
                 options: [],
                 variants: [],
              },
      [initialData]
   )

   const form = useForm<ProductFormValues>({
      resolver: zodResolver(
         formSchema
      ) as unknown as Resolver<ProductFormValues>,
      defaultValues,
   })
   useUnsavedChangesGuard(form.formState.isDirty && !loading)

   /* Close the ⋯ menu on an outside click, like every other menu in the panel. */
   React.useEffect(() => {
      if (!menuOpen) return
      const onPointerDown = (event: MouseEvent) => {
         if (!menuRef.current?.contains(event.target as Node))
            setMenuOpen(false)
      }
      const onKeyDown = (event: KeyboardEvent) => {
         if (event.key === 'Escape') setMenuOpen(false)
      }
      document.addEventListener('mousedown', onPointerDown)
      document.addEventListener('keydown', onKeyDown)
      return () => {
         document.removeEventListener('mousedown', onPointerDown)
         document.removeEventListener('keydown', onKeyDown)
      }
   }, [menuOpen])

   /**
    * Move to a step. Forward motion is only allowed up to the furthest step
    * already reached — the stepper and the review's edit buttons go through
    * here, so neither can skip validation by clicking.
    */
   const gotoStep = React.useCallback(
      (index: number) => {
         const next = Math.min(Math.max(index, 0), FORM_STEPS - 1)
         setStepIndex((previous) => {
            const target = next > previous ? Math.min(next, furthest) : next
            return target
         })
      },
      [furthest]
   )

   /** Jump from a review «ویرایش» button or the checklist — unvalidated on purpose. */
   const jumpTo = React.useCallback((name: WizardStep) => {
      const index = wizardSteps.indexOf(name)
      setFurthest((current) => Math.max(current, index))
      setStepIndex(index)
   }, [])

   const reachable = React.useCallback(
      (index: number) => index <= furthest,
      [furthest]
   )

   /* Only ever called from the form's submit while a non-review step is on
      screen — the review step's own submit path is `submitWith`. */
   const handleNext = async () => {
      const current = wizardSteps[stepIndex] as Exclude<WizardStep, 'review'>
      const fields = stepFields[current]
      const valid = await form.trigger(fields)
      if (valid) {
         const next = Math.min(stepIndex + 1, FORM_STEPS - 1)
         setFurthest((previous) => Math.max(previous, next))
         setStepIndex(next)
      }
   }

   const submit = async (values: ProductFormValues, isAvailable: boolean) => {
      try {
         setLoading(true)
         const payload = buildPayload(values, isAvailable)
         const url = initialData
            ? `/api/admin/products/${String(params.productId)}`
            : '/api/admin/products'
         const response = await fetch(url, {
            method: initialData ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            cache: 'no-store',
         })
         if (!response.ok) {
            /* 422 = the server's required-attributes gate fired on publish:
               name the missing specs and send the admin back to that step. */
            if (response.status === 422) {
               const body = (await response.json().catch(() => ({}))) as {
                  missing?: string[]
               }
               const names = body.missing ?? []
               if (names.length > 0) {
                  toast.error(
                     t('missingRequiredToast', { names: names.join('، ') })
                  )
                  jumpTo('specs')
                  return
               }
            }
            throw new Error('Product save failed')
         }

         router.refresh()
         router.push('/admin/products')
         let toastMessage = t('draftSavedToast')
         if (isAvailable) {
            toastMessage = initialData ? t('updatedToast') : t('createdToast')
         }
         toast.success(toastMessage)
      } catch {
         toast.error(commonT('genericError'))
      } finally {
         setLoading(false)
      }
   }

   const firstInvalidStep = (errors: FieldErrors<ProductFormValues>) =>
      wizardSteps
         .slice(0, -1) /* the review step has no fields to validate */
         .findIndex((name) =>
            stepFields[name as Exclude<WizardStep, 'review'>].some(
               (field) => field in errors
            )
         )

   /* Validate everything; when a hidden field is invalid, jump to its step. */
   const submitWith = (isAvailable: boolean) => {
      void form.handleSubmit(
         (values) => submit(values, isAvailable),
         (errors) => {
            const index = firstInvalidStep(errors)

            /* v8 ignore next -- every schema error maps to a wizard step, so an unknown index never occurs */
            if (index !== -1) {
               setFurthest((current) => Math.max(current, index))
               setStepIndex(index)
            }
         }
      )()
   }

   const onDelete = async () => {
      try {
         setLoading(true)
         const response = await fetch(
            `/api/admin/products/${String(params.productId)}`,
            { method: 'DELETE', cache: 'no-store' }
         )
         if (!response.ok) throw new Error('Product delete failed')
         const result = (await response.json()) as { archived?: boolean }

         router.refresh()
         router.push('/admin/products')
         toast.success(result.archived ? t('archivedToast') : t('deletedToast'))
      } catch {
         toast.error(commonT('genericError'))
      } finally {
         setLoading(false)
         setDeleteOpen(false)
      }
   }

   /* `form.watch()` reads the whole form on every render, which React Compiler
      cannot memoise — it bails out of compiling the component. `useWatch`
      subscribes to the same values through the supported hook. */
   const values = useWatch({ control: form.control }) as ProductFormValues

   const readiness = [
      {
         label: t('readinessTitleItem'),
         done: Boolean(values.title?.trim()),
         stepId: 'basic',
      },
      {
         label: t('readinessImageItem'),
         done: (values.images?.length ?? 0) > 0,
         stepId: 'media',
      },
      {
         label: t('readinessPriceItem'),
         done: (values.price ?? 0) > 0,
         stepId: 'pricing',
      },
      {
         label: t('readinessCategoryItem'),
         /* The memo always seeds this as an array, so there is no missing
            case to guard — `?? 0` here would be dead code. */
         done: values.categoryIds.length > 0,
         stepId: 'organization',
      },
      {
         label: t('readinessBrandItem'),
         done: Boolean(values.brandId),
         stepId: 'basic',
      },
   ]

   const steps = wizardSteps.map((name) => ({
      id: name,
      label: t(STEP_LABEL_KEYS[name]),
   }))

   return (
      <>
         <ConfirmDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title={t('wizardDeleteTitle')}
            /* v8 ignore next -- the dialog only opens from the menu, where initialData exists */
            description={t('wizardDeleteDescription', {
               name: initialData?.title ?? '',
            })}
            confirmLabel={t('wizardDeleteAction')}
            loading={loading}
            onConfirm={() => void onDelete()}
         />

         <div className="mx-auto w-full max-w-360 pb-12">
            <div className="px-4 pt-2 sm:px-6 lg:px-8">
               <AdminPageHeader
                  title={title}
                  description={description}
                  backHref="/admin/products"
                  backLabel={t('backToList')}
                  actions={
                     initialData ? (
                        <div ref={menuRef} className="relative">
                           <Button
                              variant="ghost"
                              size="icon"
                              disabled={loading}
                              aria-label={t('wizardMoreActions')}
                              aria-expanded={menuOpen}
                              aria-haspopup="menu"
                              onClick={() => {
                                 setMenuOpen((value) => !value)
                              }}
                           >
                              <EllipsisVerticalIcon
                                 className="size-4"
                                 aria-hidden
                              />
                           </Button>
                           {menuOpen ? (
                              <div
                                 role="menu"
                                 className="bg-popover text-popover-foreground shadow-popover absolute end-0 top-full z-30 mt-1 w-44 rounded-sm border border-border p-1"
                              >
                                 <button
                                    type="button"
                                    role="menuitem"
                                    className="text-destructive hover:bg-destructive/10 flex h-9 w-full items-center gap-2 rounded-sm px-2.5 text-xs"
                                    onClick={() => {
                                       setMenuOpen(false)
                                       setDeleteOpen(true)
                                    }}
                                 >
                                    <Trash2Icon
                                       className="size-4"
                                       aria-hidden
                                    />
                                    {t('wizardDeleteAction')}
                                 </button>
                              </div>
                           ) : null}
                        </div>
                     ) : undefined
                  }
               />
            </div>

            {/* The stepper sits inside the scroll column, so it can stick under
                the 56px top bar. On mobile it condenses to one line. */}
            <WizardStepper
               steps={steps}
               current={stepIndex}
               reachable={reachable}
               label={t('wizardStepOf', {
                  step: stepIndex + 1,
                  total: FORM_STEPS,
               })}
               onSelect={gotoStep}
               className="mt-3"
            />

            {/* Mobile progress line: the rail's labels are too wide to all fit,
                so the sentence says where you are in words. */}
            <p className="text-muted-foreground mt-2 px-4 text-xs sm:hidden">
               {t('wizardMobileProgress', {
                  step: stepIndex + 1,
                  total: FORM_STEPS,
                  label: t(STEP_LABEL_KEYS[step]),
               })}
            </p>

            <Form {...form}>
               <form
                  onSubmit={(event) => {
                     event.preventDefault()
                     if (isLastStep) {
                        submitWith(true)
                     } else {
                        void handleNext()
                     }
                  }}
                  className="mt-4 grid grid-cols-1 items-start gap-6 px-4 sm:px-6 lg:grid-cols-(--grid-wizard) lg:px-8"
               >
                  <div className="flex min-w-0 flex-col gap-5">
                     {step === 'review' ? (
                        <StepReview
                           form={form}
                           categories={categories}
                           brands={brands}
                           onEditStep={jumpTo}
                        />
                     ) : (
                        <StepBody
                           step={step}
                           form={form}
                           categories={categories}
                           brands={brands}
                           loading={loading}
                           onCategoryCreated={() => {
                              router.refresh()
                           }}
                        />
                     )}
                  </div>

                  {/* Sticky companion: what the shopper will see, and what is
                      still missing. Hidden on a phone, where it would push the
                      form below the fold for no benefit. */}
                  {/* `top-20`, not `top-32`: the topbar sits *outside* the
                     scroll container, so nothing extra needs clearing. 128px of
                     assumed chrome left the preview card floating below the fold. */}
                  <aside className="top-20 hidden flex-col gap-5 lg:sticky lg:flex">
                     <ProductPreviewCard
                        title={values.title ?? ''}
                        price={values.price ?? 0}
                        discount={values.discount ?? 0}
                        images={values.images ?? []}
                        brand={
                           brands.find((b) => b.id === values.brandId)?.title
                        }
                        published={Boolean(initialData?.isAvailable)}
                     />
                     <ReadinessChecklist
                        items={readiness}
                        onJump={(stepId) => {
                           jumpTo(stepId as WizardStep)
                        }}
                     />
                  </aside>

                  {/* The action bar spans both columns and sticks to the
                      bottom, so «ذخیره و انتشار» is never scrolled away. */}
                  <div className="bg-background/95 sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:col-span-2 lg:-mx-8 lg:px-8">
                     <Button
                        type="button"
                        variant="ghost"
                        disabled={loading || stepIndex === 0}
                        onClick={() => {
                           gotoStep(stepIndex - 1)
                        }}
                     >
                        {t('wizardBack')}
                     </Button>
                     <div className="flex flex-wrap items-center gap-2">
                        {isLastStep ? (
                           <>
                              <Button
                                 type="button"
                                 variant="outline"
                                 loading={loading}
                                 loadingLabel={commonT('saving')}
                                 onClick={() => {
                                    submitWith(false)
                                 }}
                              >
                                 {t('saveDraft')}
                              </Button>
                              <Button
                                 type="submit"
                                 loading={loading}
                                 loadingLabel={commonT('saving')}
                              >
                                 {initialData
                                    ? commonT('saveChanges')
                                    : t('publish')}
                              </Button>
                           </>
                        ) : (
                           /* Say where the button goes — «بعدی: تصاویر» —
                              without borrowing the stepper pill's exact
                              accessible name, which a screen reader would
                              then see twice. */
                           <Button
                              type="submit"
                              loading={loading}
                              loadingLabel={commonT('saving')}
                           >
                              {t('wizardNextTo', {
                                 label: t(
                                    STEP_LABEL_KEYS[
                                       wizardSteps[
                                          Math.min(
                                             stepIndex + 1,
                                             FORM_STEPS - 1
                                          )
                                       ]
                                    ]
                                 ),
                              })}
                           </Button>
                        )}
                     </div>
                  </div>
               </form>
            </Form>
         </div>
      </>
   )
}
