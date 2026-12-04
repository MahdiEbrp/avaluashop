'use client'

import { AlertModal } from '@/components/admin/modals/alert-modal'
import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { Button } from '@/components/admin/ui/button'
import { Form } from '@/components/admin/ui/form'
import { Separator } from '@/components/admin/ui/separator'
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes'
import type { Brand, Category } from '@/generated/prisma/client'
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
import { cn } from '@/lib/utils'
import { CheckIcon, Trash } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { type FieldErrors, type Resolver, useForm } from 'react-hook-form'
import { toast } from 'react-hot-toast'

import { StepBasic } from './steps/step-basic'
import { StepMedia } from './steps/step-media'
import { StepOrganization } from './steps/step-organization'
import { StepPricing } from './steps/step-pricing'
import { StepReview } from './steps/step-review'
import { StepSpecs } from './steps/step-specs'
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
   review: 'wizardStepReview',
} as const

const FORM_STEPS = wizardSteps.length

interface ProductFormProps {
   initialData: ProductWizardData | null
   categories: Category[]
   brands: Brand[]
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

   const [open, setOpen] = useState(false)
   const [loading, setLoading] = useState(false)
   const [stepIndex, setStepIndex] = useState(0)

   const title = initialData ? t('editTitle') : t('createTitle')
   const description = initialData ? t('editDesc') : t('createDesc')
   const step = wizardSteps[stepIndex]
   const isLastStep = step === 'review'

   const defaultValues: ProductFormValues = initialData
      ? {
           title: initialData.title,
           description: initialData.description ?? '',
           keywords: (initialData.keywords ?? []).join(', '),
           images: initialData.images,
           price: initialData.price,
           discount: initialData.discount,
           stock: initialData.stock,
           categoryIds: initialData.categories.map((category) => category.id),
           brandId: initialData.brandId,
           isFeatured: initialData.isFeatured,
           isFastDelivery: initialData.isFastDelivery,
           isPhysical: initialData.isPhysical,
           attributes: attributeDraftsFromRows(initialData.attributeValues),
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
        }

   const form = useForm<ProductFormValues>({
      resolver: zodResolver(formSchema) as unknown as Resolver<ProductFormValues>,
      defaultValues,
   })
   useUnsavedChangesGuard(form.formState.isDirty && !loading)

   const gotoStep = (index: number) => {
      setStepIndex(Math.min(Math.max(index, 0), FORM_STEPS - 1))
   }

   const handleNext = async () => {
      const current = wizardSteps[stepIndex]
      /* v8 ignore next 3 -- every call site (the next button and the form submit handler) only runs this at non-review steps */
      if (current === 'review') {
         gotoStep(stepIndex + 1)
         return
      }
      const fields = stepFields[current]
      const valid = await form.trigger(fields)
      if (valid) gotoStep(stepIndex + 1)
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
                  setStepIndex(wizardSteps.indexOf('specs'))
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

            /* v8 ignore next -- every schema error path maps to a wizard step, so an unknown index never occurs */
            if (index !== -1) setStepIndex(index)
         }
      )()
   }

   const handleSaveDraft = () => {
      submitWith(false)
   }

   const handlePublish = () => {
      submitWith(true)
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
         setOpen(false)
      }
   }

   return (
      <>
         <AlertModal
            isOpen={open}
            onClose={() => {
               setOpen(false)
            }}
            onConfirm={() => {
               void onDelete()
            }}
            loading={loading}
         />
         <AdminPageHeader
            title={title}
            description={description}
            backHref="/admin/products"
            backLabel={t('backToList')}
            actions={
               initialData ? (
                  <Button
                     disabled={loading}
                     variant="destructive"
                     size="sm"
                     aria-label={commonT('delete')}
                     onClick={() => {
                        setOpen(true)
                     }}
                  >
                     <Trash className="h-4 w-4" />
                  </Button>
               ) : undefined
            }
         />
         <Separator />

         <ol
            aria-label={t('wizardStepOf', {
               step: stepIndex + 1,
               total: FORM_STEPS,
            })}
            className="flex flex-wrap items-center gap-1 py-2 sm:gap-2"
         >
            {wizardSteps.map((name, index) => {
               const reached = index <= stepIndex
               const current = index === stepIndex
               let pillClass = 'border-border text-muted-foreground'
               if (current) {
                  pillClass = 'border-digikala bg-digikala-soft text-digikala'
               } else if (reached) {
                  pillClass = 'border-border text-foreground hover:border-digikala/50'
               }
               return (
                  <li key={name}>
                     <button
                        type="button"
                        aria-label={t(STEP_LABEL_KEYS[name])}
                        aria-current={current ? 'step' : undefined}
                        className={cn(
                           'flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-2xs font-medium transition sm:text-xs',
                           pillClass
                        )}
                        onClick={() => {
                           gotoStep(index)
                        }}
                     >
                        <span
                           aria-hidden="true"
                           className="flex h-5 w-5 items-center justify-center rounded-full bg-secondary text-3xs tabular-nums"
                        >
                           {reached && !current ? (
                              <CheckIcon className="h-3 w-3" />
                           ) : (
                              index + 1
                           )}
                        </span>
                        <span className="hidden sm:inline">{t(STEP_LABEL_KEYS[name])}</span>
                     </button>
                  </li>
               )
            })}
         </ol>

         <Form {...form}>
            <form
               onSubmit={(event) => {
                  event.preventDefault()
                  if (isLastStep) {
                     handlePublish()
                  } else {
                     void handleNext()
                  }
               }}
               className="w-full max-w-5xl space-y-6"
            >
               {step === 'basic' ? (
                  <StepBasic
                     form={form}
                     brands={brands}
                     disabled={loading}
                     onBrandCreated={() => {
                        router.refresh()
                     }}
                  />
               ) : null}
               {step === 'media' ? <StepMedia form={form} disabled={loading} /> : null}
               {step === 'pricing' ? (
                  <StepPricing form={form} disabled={loading} />
               ) : null}
               {step === 'organization' ? (
                  <StepOrganization
                     form={form}
                     categories={categories}
                     disabled={loading}
                     onCategoryCreated={() => {
                        router.refresh()
                     }}
                  />
               ) : null}
               {step === 'specs' ? (
                  <StepSpecs form={form} disabled={loading} />
               ) : null}
               {step === 'review' ? (
                  <StepReview
                     form={form}
                     categories={categories}
                     brands={brands}
                     onEditStep={(next) => {
                        gotoStep(wizardSteps.indexOf(next))
                     }}
                  />
               ) : null}

               <div className="sticky bottom-0 z-10 -mx-2 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background/95 px-2 py-3 backdrop-blur">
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
                              disabled={loading}
                              onClick={handleSaveDraft}
                           >
                              {t('saveDraft')}
                           </Button>
                           <Button type="button" disabled={loading} onClick={handlePublish}>
                              {initialData ? commonT('saveChanges') : t('publish')}
                           </Button>
                        </>
                     ) : (
                        <Button type="button" disabled={loading} onClick={() => {
                           void handleNext()
                        }}>
                           {t('wizardNext')}
                        </Button>
                     )}
                  </div>
               </div>
            </form>
         </Form>
      </>
   )
}
