'use client'

import { AlertModal } from '@/components/modals/alert-modal'
import { Heading } from '@/components/native/heading'
import { Button } from '@/components/ui/button'
import {
   Form,
   FormControl,
   FormField,
   FormItem,
   FormLabel,
   FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import {
   normalizeIranianMobile,
   normalizeIranianPostalCode,
   normalizePersianText,
} from '@/lib/address'
import { zodResolver } from '@hookform/resolvers/zod'
import { Trash } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'react-hot-toast'
import * as z from 'zod'

/* The browser cannot see a server message, so the customer's own language is
   used for the field-level rules. The same rules run again in
   `src/lib/address.ts` on the server, which is the authoritative check. */
const IRANIAN_MOBILE = /^09\d{9}$/
const IRANIAN_POSTAL_CODE = /^\d{10}$/

const formSchema = z.object({
   city: z
      .string()
      .transform(normalizePersianText)
      .pipe(z.string().min(1).max(80)),
   address: z
      .string()
      .transform(normalizePersianText)
      .pipe(z.string().min(5).max(500)),
   phone: z
      .string()
      .transform(normalizeIranianMobile)
      .pipe(z.string().regex(IRANIAN_MOBILE)),
   postalCode: z
      .string()
      .transform(normalizeIranianPostalCode)
      .pipe(z.string().regex(IRANIAN_POSTAL_CODE)),
})

type AddressFormValues = z.input<typeof formSchema>

/** The columns the editor renders; nothing else is passed to the client. */
interface EditableAddress {
   id: string
   city: string
   address: string
   phone: string
   postalCode: string
}

interface AddressFormProps {
   initialData: EditableAddress | null
}

export const AddressForm: React.FC<AddressFormProps> = ({ initialData }) => {
   const t = useTranslations('profile')
   const commonT = useTranslations('common')
   const router = useRouter()

   const [open, setOpen] = useState(false)
   const [loading, setLoading] = useState(false)

   const title = initialData ? t('editAddressTitle') : t('createAddressTitle')
   const description = initialData
      ? t('editAddressDesc')
      : t('createAddressDesc')
   const toastMessage = initialData ? t('addressUpdated') : t('addressCreated')
   const action = initialData ? commonT('saveChanges') : t('submitAddress')

   const form = useForm<AddressFormValues>({
      resolver: zodResolver(formSchema),
      defaultValues: initialData
         ? {
              city: initialData.city,
              address: initialData.address,
              phone: initialData.phone,
              postalCode: initialData.postalCode,
           }
         : {
              phone: '',
              city: '',
              address: '',
              postalCode: '',
           },
   })

   const onSubmit = async (data: AddressFormValues) => {
      try {
         setLoading(true)

         /* An edit used to `POST /api/addresses`, which created a duplicate
            address instead of updating the one on screen. */
         const response = await fetch(
            initialData
               ? `/api/addresses/${encodeURIComponent(initialData.id)}`
               : '/api/addresses',
            {
               method: initialData ? 'PATCH' : 'POST',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify(data),
               cache: 'no-store',
            }
         )

         /* `fetch` resolves for 4xx/5xx too; without this check the customer
            saw the success toast after a rejected save. */
         if (!response.ok) throw new Error(`ADDRESS_SAVE_FAILED:${response.status}`)

         router.refresh()
         router.push(`/profile/addresses`)
         toast.success(toastMessage)
      } catch {
         toast.error(commonT('genericError'))
      } finally {
         setLoading(false)
      }
   }

   const onDelete = async () => {
      /* Programmatic path only: the affordance is hidden without an id. */
      /* v8 ignore next */
      if (!initialData) return

      try {
         setLoading(true)

         const response = await fetch(
            `/api/addresses/${encodeURIComponent(initialData.id)}`,
            {
               method: 'DELETE',
               cache: 'no-store',
            }
         )

         if (!response.ok) throw new Error(`ADDRESS_DELETE_FAILED:${response.status}`)

         router.refresh()
         router.push(`/profile/addresses`)
         toast.success(t('addressDeleted'))
      } catch {
         toast.error(t('addressDeleteFailed'))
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
         <div className="flex items-center justify-between">
            <Heading title={title} description={description} />
            {initialData && (
               <Button
                  disabled={loading}
                  variant="destructive"
                  size="sm"
                  aria-label={t('deleteAddressAria')}
                  onClick={() => {
                     setOpen(true)
                  }}
               >
                  <Trash className="h-4" />
               </Button>
            )}
         </div>
         <Separator />
         <Form {...form}>
            <form
               onSubmit={(event) => {
                  void form.handleSubmit(onSubmit)(event)
               }}
               className="space-y-8 w-full"
            >
               <div className="md:grid md:grid-cols-3 gap-8">
                  <FormField
                     control={form.control}
                     name="city"
                     render={({ field }) => (
                        <FormItem>
                           <FormLabel>{t('colCity')}</FormLabel>
                           <FormControl>
                              <Input
                                 disabled={loading}
                                 autoComplete="address-level2"
                                 placeholder={t('cityPlaceholder')}
                                 {...field}
                              />
                           </FormControl>
                           <FormMessage />
                        </FormItem>
                     )}
                  />

                  <FormField
                     control={form.control}
                     name="phone"
                     render={({ field }) => (
                        <FormItem>
                           <FormLabel>{t('colPhone')}</FormLabel>
                           <FormControl>
                              {/* `tel` + numeric hints keep the Persian keyboard
                                  from offering letters for a phone number. */}
                              <Input
                                 disabled={loading}
                                 type="tel"
                                 inputMode="tel"
                                 dir="ltr"
                                 autoComplete="tel-national"
                                 placeholder={t('phonePlaceholder')}
                                 {...field}
                              />
                           </FormControl>
                           <FormMessage />
                        </FormItem>
                     )}
                  />
                  <FormField
                     control={form.control}
                     name="postalCode"
                     render={({ field }) => (
                        <FormItem>
                           <FormLabel>{t('colPostal')}</FormLabel>
                           <FormControl>
                              <Input
                                 disabled={loading}
                                 inputMode="numeric"
                                 dir="ltr"
                                 autoComplete="postal-code"
                                 placeholder={t('postalPlaceholder')}
                                 {...field}
                              />
                           </FormControl>
                           <FormMessage />
                        </FormItem>
                     )}
                  />
                  <div className="col-span-2">
                     <FormField
                        control={form.control}
                        name="address"
                        render={({ field }) => (
                           <FormItem>
                              <FormLabel>{t('exactAddressLabel')}</FormLabel>
                              <FormControl>
                                 <Textarea
                                    disabled={loading}
                                    rows={3}
                                    autoComplete="street-address"
                                    placeholder={t('exactAddressPlaceholder')}
                                    {...field}
                                 />
                              </FormControl>
                              <FormMessage />
                           </FormItem>
                        )}
                     />
                  </div>
               </div>
               <Button disabled={loading} className="ml-auto" type="submit">
                  {action}
               </Button>
            </form>
         </Form>
      </>
   )
}
