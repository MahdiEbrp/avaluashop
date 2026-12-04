'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
   normalizeIranianMobile,
   normalizeIranianPostalCode,
   normalizePersianText,
} from '@/lib/address'
import { lineUnitSale } from '@/lib/mini-cart'
import { roundToman } from '@/lib/money'
import { redirectToPayment } from '@/lib/payments/redirect'
import messages from '@/message/fa.json'
import { CartContextProvider, useCartContext } from '@/state/Cart'
import { UserContextProvider, useUserContext } from '@/state/User'
import { createTranslator, useTranslations } from 'next-intl'
import Link from 'next/link'
import {
   useEffect,
   useMemo,
   useRef,
   useState,
   useSyncExternalStore,
} from 'react'

interface Address {
   id: string
   address: string
   city: string
   phone: string
   postalCode: string
}

interface ShippingMethod {
   id: string
   code: string
   title: string
   description: string | null
   type: 'FlatRate' | 'Free' | 'FreeAbove' | 'CarrierCalculated'
   amount: number
   freeAbove: number | null
   available: boolean
   unavailableReason: string | null
}

interface CartLine {
   productId: string
   count: number
   variantId?: string | null
   /** Variant override snapshot; null price/discount inherit the product. */
   variant?: {
      title: string | null
      price: number | null
      discount: number | null
   } | null
   product: { price: number; discount: number; title: string }
}

interface StoreSettings {
   taxEnabled: boolean
   taxRate: number
   taxLabel: string
}

/* React 19 deprecates FormEvent; only preventDefault is used here. */
interface SubmitEvent {
   preventDefault: () => void
}

const checkoutT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'checkout',
})
const commonStaticT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'common',
})

/* The orders route answers in two shapes: plain text for the legacy errors and
   JSON for the shipping ones. Reading only one of them showed raw JSON (or the
   wrong message) to the customer. */
const ORDER_MESSAGES: Record<string, string> = {
   'Discount code is invalid or expired': checkoutT('errInvalidDiscount'),
   'Your cart is empty': checkoutT('errEmptyCart'),
   'A valid shipping address is required': checkoutT('errAddressRequired'),
   'Shipping address not found': checkoutT('errAddressNotFound'),
   SHIPPING_METHOD_REQUIRED: checkoutT('errShippingRequired'),
   SHIPPING_METHOD_UNAVAILABLE: checkoutT('errShippingUnavailable'),
   SHIPPING_NOT_AVAILABLE_FOR_CITY: checkoutT('errCityNotSupported'),
   INVALID_ORDER_REQUEST: checkoutT('errInvalidOrder'),
   INSUFFICIENT_STOCK: checkoutT('errInsufficientStock'),
}

async function orderErrorMessage(response: Response) {
   const raw = await response.text()
   let code = raw.trim()

   try {
      const parsed = JSON.parse(raw) as { message?: unknown }
      if (typeof parsed?.message === 'string') code = parsed.message
   } catch {
      /* Plain-text body; `code` already holds it. */
   }

   if (ORDER_MESSAGES[code]) return ORDER_MESSAGES[code]

   /* Still map an unexplained 409 to the stock message, but only after the
      known codes have had their chance. */
   if (response.status === 409) {
      return checkoutT('errInsufficientStock')
   }

   return code || checkoutT('errOrderSubmitFailed')
}

const money = new Intl.NumberFormat('fa-IR')
const toman = (value: number) =>
   commonStaticT('toman', { amount: money.format(Math.round(value)) })

/* A method the shopper cannot use costs nothing; a free-above method is free
   once the discounted subtotal clears its threshold. */
function shippingFee(
   method: ShippingMethod | undefined,
   afterDiscount: number
) {
   if (!method?.available) return 0
   if (method.type === 'Free') return 0
   if (method.type === 'FreeAbove') {
      const threshold = method.freeAbove ?? Infinity
      return afterDiscount >= threshold ? 0 : method.amount
   }
   return method.amount
}

function isShippingMethod(value: unknown): value is ShippingMethod {
   if (typeof value !== 'object' || value === null) return false
   const candidate = value as Partial<ShippingMethod>
   return (
      typeof candidate.id === 'string' &&
      typeof candidate.available === 'boolean'
   )
}

function methodNote(method: ShippingMethod) {
   if (!method.available) {
      return method.unavailableReason === 'CITY_NOT_SUPPORTED'
         ? checkoutT('noteCityUnsupported')
         : checkoutT('noteCarrierOffline')
   }
   if (method.type === 'Free') return checkoutT('free')
   if (method.type === 'FreeAbove') {
      return checkoutT('noteFreeAbove', {
         threshold: money.format(method.freeAbove ?? 0),
         amount: toman(method.amount),
      })
   }
   return toman(method.amount)
}

type ShippingSectionState = 'loading' | 'failed' | 'none' | 'blocked' | 'list'

function shippingSectionState(
   loading: boolean,
   failed: boolean,
   methods: ShippingMethod[]
): ShippingSectionState {
   if (loading) return 'loading'
   if (failed) return 'failed'
   if (methods.length === 0) return 'none'
   if (methods.some((method) => method.available)) return 'list'
   return 'blocked'
}

function subscribeToLocation(onChange: () => void) {
   globalThis.addEventListener('popstate', onChange)
   return () => {
      globalThis.removeEventListener('popstate', onChange)
   }
}

function readLocationSearch() {
   return globalThis.location.search
}

function noLocationSearch() {
   return ''
}

/* The payment outcome arrives in the URL. It is derived during render rather
   than written into state from an effect, so the notice appears on first
   client render after hydration without cascading state updates. */
function paymentNoticeFor(search: string): { error: string; pending: boolean } {
   const params = new URLSearchParams(search)
   const paymentResult = params.get('payment')

   if (paymentResult === 'success') {
      return {
         error: params.get('orderId') ? '' : checkoutT('noticeMissingOrderId'),
         pending: false,
      }
   }
   if (paymentResult === 'failed') {
      return {
         error: checkoutT('noticePaymentFailed'),
         pending: false,
      }
   }
   if (paymentResult === 'pending') {
      return {
         error: checkoutT('noticePaymentPending'),
         pending: true,
      }
   }
   return { error: '', pending: false }
}

function submitLabel(submitting: boolean, paymentPending: boolean) {
   if (paymentPending) return checkoutT('submitPending')
   if (submitting) return checkoutT('submitRedirecting')
   return checkoutT('submitPay')
}

function paymentErrorMessage(code: unknown) {
   if (code === 'TABAPAY_AMOUNT_OUT_OF_RANGE')
      return checkoutT('errAmountRange')
   if (code === 'TABAPAY_NOT_CONFIGURED') {
      return checkoutT('errGatewayNotConfigured')
   }
   return checkoutT('errGatewayConnectFailed')
}

export default function CheckoutPage() {
   return (
      <UserContextProvider>
         <CartContextProvider>
            <CheckoutContent />
         </CartContextProvider>
      </UserContextProvider>
   )
}

function CheckoutContent() {
   const t = useTranslations('checkout')
   const { user, loading: userLoading } = useUserContext()
   const { cart, loading: cartLoading } = useCartContext()
   const [addresses, setAddresses] = useState<Address[]>([])
   const [selectedAddress, setSelectedAddress] = useState('')
   const [shippingMethods, setShippingMethods] = useState<ShippingMethod[]>([])
   const [selectedShippingMethod, setSelectedShippingMethod] = useState('')
   const [shippingLoading, setShippingLoading] = useState(true)
   const [shippingLoadFailed, setShippingLoadFailed] = useState(false)
   const [storeSettings, setStoreSettings] = useState<StoreSettings>({
      taxEnabled: true,
      taxRate: 0.09,
      taxLabel: t('defaultTaxLabel'),
   })
   const [discountCode, setDiscountCode] = useState('')
   const [loadingAddresses, setLoadingAddresses] = useState(true)
   const [savingAddress, setSavingAddress] = useState(false)
   const [submitting, setSubmitting] = useState(false)
   // Keep one key for this checkout view so retries after an uncertain response
   // resolve to the same server-side order rather than reserving stock twice.
   const orderRequestKey = useRef<string | null>(null)
   const locationSearch = useSyncExternalStore(
      subscribeToLocation,
      readLocationSearch,
      noLocationSearch
   )
   const paymentNotice = useMemo(
      () => paymentNoticeFor(locationSearch),
      [locationSearch]
   )
   const [submittedPending, setPaymentPending] = useState(false)
   const paymentPending = submittedPending || paymentNotice.pending
   /* null means "no message set by the user yet", so the URL notice shows.
      Any string (including '') set by a handler takes precedence. */
   const [error, setError] = useState<string | null>(null)
   const visibleError = error ?? paymentNotice.error
   const [success, setSuccess] = useState('')
   const [showAddressForm, setShowAddressForm] = useState(false)
   const [form, setForm] = useState({
      city: '',
      address: '',
      phone: '',
      postalCode: '',
   })

   useEffect(() => {
      const params = new URLSearchParams(globalThis.location.search)
      const paymentResult = params.get('payment')

      if (paymentResult === 'success') {
         const orderId = params.get('orderId')
         if (!orderId) return

         let cancelled = false
         fetch('/api/orders', { cache: 'no-store' })
            .then(async (response) => {
               if (!response.ok) throw new Error(t('errFetchOrderStatus'))
               return response.json()
            })
            .then(
               (orders: { id: string; number: number; isPaid: boolean }[]) => {
                  const confirmedOrder = orders.find(
                     (order) => order.id === orderId
                  )
                  if (!confirmedOrder?.isPaid) {
                     throw new Error(t('errOrderNotPaidYet'))
                  }
                  if (!cancelled) {
                     setSuccess(
                        t('successOrderConfirmed', {
                           number: money.format(confirmedOrder.number),
                        })
                     )
                  }
               }
            )
            .catch((error_: unknown) => {
               if (!cancelled) {
                  setError(
                     error_ instanceof Error
                        ? error_.message
                        : t('errVerifyPayment')
                  )
               }
            })

         return () => {
            cancelled = true
         }
      }
   }, [t])

   useEffect(() => {
      if (!user) return

      let cancelled = false
      fetch('/api/addresses', { cache: 'no-store' })
         .then(async (response) => {
            if (!response.ok) throw new Error(t('errFetchAddresses'))
            return response.json()
         })
         .then((items: Address[]) => {
            if (cancelled) return
            setAddresses(items)
            if (items.length > 0) setSelectedAddress(items[0].id)
         })
         .catch((error_: unknown) => {
            if (!cancelled)
               setError(
                  error_ instanceof Error
                     ? error_.message
                     : t('errFetchAddressesFallback')
               )
         })
         .finally(() => {
            if (!cancelled) setLoadingAddresses(false)
         })

      return () => {
         cancelled = true
      }
   }, [user, t])

   useEffect(() => {
      const address = addresses.find((item) => item.id === selectedAddress)
      if (!user || !address) {
         // eslint-disable-next-line react-hooks/set-state-in-effect -- reset loading when no destination is selected
         setShippingLoading(false)
         return
      }

      let cancelled = false
      setShippingLoading(true)
      setShippingLoadFailed(false)

      Promise.all([
         fetch(
            `/api/shipping-methods?city=${encodeURIComponent(address.city)}`,
            { cache: 'no-store' }
         ),
         fetch('/api/store-settings', { cache: 'no-store' }),
      ])
         .then(async ([shippingResponse, settingsResponse]) => {
            if (!shippingResponse.ok || !settingsResponse.ok) {
               throw new Error(t('errFetchShippingSettings'))
            }
            const [rawMethods, settings] = await Promise.all([
               shippingResponse.json() as Promise<unknown>,
               settingsResponse.json() as Promise<StoreSettings>,
            ])
            if (cancelled) return
            const methods = Array.isArray(rawMethods)
               ? rawMethods.filter(isShippingMethod)
               : []
            setShippingMethods(methods)
            setSelectedShippingMethod((current) =>
               methods.some(
                  (method) => method.id === current && method.available
               )
                  ? current
                  : (methods.find((method) => method.available)?.id ?? '')
            )
            setStoreSettings({
               taxEnabled:
                  typeof settings.taxEnabled === 'boolean'
                     ? settings.taxEnabled
                     : true,
               taxRate:
                  typeof settings.taxRate === 'number'
                     ? settings.taxRate
                     : 0.09,
               taxLabel:
                  typeof settings.taxLabel === 'string'
                     ? settings.taxLabel
                     : t('defaultTaxLabel'),
            })
         })
         .catch((error_: unknown) => {
            if (!cancelled) {
               setShippingLoadFailed(true)
               setError(
                  error_ instanceof Error
                     ? error_.message
                     : t('errFetchCheckoutSettings')
               )
            }
         })
         .finally(() => {
            if (!cancelled) setShippingLoading(false)
         })

      return () => {
         cancelled = true
      }
   }, [user, addresses, selectedAddress, t])

   const sectionState = shippingSectionState(
      shippingLoading,
      shippingLoadFailed,
      shippingMethods
   )

   const totals = useMemo(() => {
      /* The cart API sends plain numbers; the context type is loose. Unit
         prices are variant-aware: a variant override inherits the product
         value when null, exactly like the order the server will charge. */
      const items = (cart?.items ?? []) as readonly CartLine[]
      const subtotal = items.reduce(
         (sum, item) => sum + item.count * lineUnitSale(item).price,
         0
      )
      const productDiscount = items.reduce(
         (sum, item) => sum + item.count * lineUnitSale(item).discount,
         0
      )
      const afterDiscount = Math.max(0, subtotal - productDiscount)
      const method = shippingMethods.find(
         (item) => item.id === selectedShippingMethod
      )
      const shipping = shippingFee(method, afterDiscount)
      /* The same integer-Toman rounding the server applies, so the estimate on
         screen cannot differ from the amount the order is charged by a Toman. */
      const tax = storeSettings.taxEnabled
         ? roundToman(afterDiscount * storeSettings.taxRate)
         : 0
      return {
         subtotal,
         productDiscount,
         shipping: roundToman(shipping),
         tax,
         payable: roundToman(afterDiscount + tax + shipping),
      }
   }, [cart, shippingMethods, selectedShippingMethod, storeSettings])

   async function saveAddress(event: SubmitEvent) {
      event.preventDefault()

      /* Persian digits and a +98 prefix are accepted on screen and normalized
         here; the server repeats the check because a body is never trusted. */
      const payload = {
         city: normalizePersianText(form.city),
         address: normalizePersianText(form.address),
         phone: normalizeIranianMobile(form.phone),
         postalCode: normalizeIranianPostalCode(form.postalCode),
      }

      if (payload.phone === '' || payload.postalCode === '') {
         setError(
            payload.phone === ''
               ? t('errInvalidMobile')
               : t('errInvalidPostalCode')
         )
         return
      }

      setSavingAddress(true)
      setError('')

      try {
         const response = await fetch('/api/addresses', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
         })
         if (!response.ok) throw new Error(t('errSaveAddress'))
         const address = (await response.json()) as Address
         setAddresses((current) => [...current, address])
         setSelectedAddress(address.id)
         setShowAddressForm(false)
         setForm({ city: '', address: '', phone: '', postalCode: '' })
      } catch (error_: unknown) {
         setError(
            error_ instanceof Error
               ? error_.message
               : t('errSaveAddressFallback')
         )
      } finally {
         setSavingAddress(false)
      }
   }

   async function submitOrder() {
      /* The trigger button is already disabled without a selection; this guard
         only protects a programmatic call. */
      /* v8 ignore next 3 */
      if (!selectedAddress) {
         setError(t('errSelectAddressFirst'))
         return
      }

      setSubmitting(true)
      setError('')
      setSuccess('')

      try {
         if (!orderRequestKey.current)
            orderRequestKey.current = globalThis.crypto.randomUUID()
         const response = await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               addressId: selectedAddress,
               idempotencyKey: orderRequestKey.current,
               shippingMethodId: selectedShippingMethod || undefined,
               discountCode: discountCode.trim() || undefined,
            }),
         })
         if (!response.ok) throw new Error(await orderErrorMessage(response))
         const order = await response.json()
         const paymentResponse = await fetch('/api/payments/tabapay', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: order.id }),
         })
         const paymentBody = await paymentResponse.json().catch(() => ({}))
         if (paymentResponse.status === 202) {
            setPaymentPending(true)
            setError(t('errPaymentCreateUncertain'))
            return
         }
         if (!paymentResponse.ok) {
            throw new Error(paymentErrorMessage(paymentBody.message))
         }
         /* The body was already consumed for the 202 check above; reading it a
            second time throws and would abort the redirect entirely. */
         const { paymentUrl } = paymentBody
         if (typeof paymentUrl !== 'string')
            throw new Error(t('errInvalidPaymentUrl'))
         redirectToPayment(paymentUrl)
      } catch (error_: unknown) {
         setError(
            error_ instanceof Error ? error_.message : t('errSubmitFallback')
         )
      } finally {
         setSubmitting(false)
      }
   }

   const addressesLoading = user ? loadingAddresses : false

   if (userLoading || cartLoading || addressesLoading) {
      return (
         <div className="container mx-auto p-6 text-center" dir="rtl">
            {t('loadingCheckout')}
         </div>
      )
   }

   if (!user) {
      return (
         <div className="container mx-auto max-w-2xl p-6" dir="rtl">
            <Card>
               <CardContent className="space-y-4 p-6 text-center">
                  <h1 className="text-xl font-bold">{t('loginPrompt')}</h1>
                  <Link href="/login">
                     <Button className="w-full">{t('loginButton')}</Button>
                  </Link>
               </CardContent>
            </Card>
         </div>
      )
   }

   if (success) {
      return (
         <div className="container mx-auto max-w-2xl p-6" dir="rtl">
            <Card>
               <CardContent className="space-y-4 p-6 text-center">
                  <h1 className="text-2xl font-bold text-primary">
                     {t('paymentConfirmedHeading')}
                  </h1>
                  <p>{success}</p>
                  <p className="text-sm text-muted-foreground">
                     {t('paymentConfirmedDesc')}
                  </p>
                  <Link href="/">
                     <Button className="w-full">{t('backToShop')}</Button>
                  </Link>
               </CardContent>
            </Card>
         </div>
      )
   }

   if (!cart?.items?.length) {
      return (
         <div className="container mx-auto max-w-2xl p-6" dir="rtl">
            <Card>
               <CardContent className="space-y-4 p-6 text-center">
                  <h1 className="text-xl font-bold">{t('emptyCartHeading')}</h1>
                  <Link href="/products">
                     <Button>{t('browseProducts')}</Button>
                  </Link>
               </CardContent>
            </Card>
         </div>
      )
   }

   return (
      <div className="container mx-auto max-w-5xl space-y-5 p-4 py-8" dir="rtl">
         <header className="space-y-1">
            <h1 className="text-2xl font-bold">{t('heading')}</h1>
            <p className="text-sm text-muted-foreground">{t('subheading')}</p>
         </header>

         {visibleError && (
            <div
               role="alert"
               className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm"
            >
               {visibleError}
            </div>
         )}

         <div className="grid gap-5 md:grid-cols-3">
            <div className="space-y-5 md:col-span-2">
               <Card>
                  <CardHeader>
                     <h2 className="font-bold">{t('shippingAddressTitle')}</h2>
                  </CardHeader>
                  <CardContent className="space-y-4">
                     {addresses.length > 0 ? (
                        <div className="space-y-3">
                           {addresses.map((address) => (
                              <label
                                 key={address.id}
                                 aria-label={`${address.city} ${address.address}`}
                                 className="flex cursor-pointer gap-3 rounded-lg border p-3"
                              >
                                 <input
                                    type="radio"
                                    name="shipping-address"
                                    value={address.id}
                                    checked={selectedAddress === address.id}
                                    onChange={() => {
                                       setSelectedAddress(address.id)
                                    }}
                                    className="mt-1"
                                 />
                                 <span className="space-y-1 text-sm">
                                    <span className="block font-semibold">
                                       {address.city}
                                    </span>
                                    <span className="block">
                                       {address.address}
                                    </span>
                                    <span className="block text-muted-foreground">
                                       {t('postalAndPhone', {
                                          postalCode: address.postalCode,
                                          phone: address.phone,
                                       })}
                                    </span>
                                 </span>
                              </label>
                           ))}
                        </div>
                     ) : (
                        <p className="text-sm text-muted-foreground">
                           {t('noAddresses')}
                        </p>
                     )}

                     <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                           setShowAddressForm((value) => !value)
                        }}
                     >
                        {showAddressForm
                           ? t('closeAddressForm')
                           : t('addNewAddress')}
                     </Button>

                     {showAddressForm && (
                        <form
                           onSubmit={(event) => {
                              void saveAddress(event)
                           }}
                           className="space-y-3 rounded-lg border p-4"
                        >
                           <div className="space-y-1">
                              <Label htmlFor="city">{t('cityLabel')}</Label>
                              <Input
                                 id="city"
                                 required
                                 value={form.city}
                                 onChange={(event) => {
                                    setForm({
                                       ...form,
                                       city: event.target.value,
                                    })
                                 }}
                              />
                           </div>
                           <div className="space-y-1">
                              <Label htmlFor="address">
                                 {t('fullAddressLabel')}
                              </Label>
                              <Textarea
                                 id="address"
                                 required
                                 value={form.address}
                                 onChange={(event) => {
                                    setForm({
                                       ...form,
                                       address: event.target.value,
                                    })
                                 }}
                              />
                           </div>
                           <div className="grid gap-3 sm:grid-cols-2">
                              <div className="space-y-1">
                                 <Label htmlFor="phone">
                                    {t('phoneLabel')}
                                 </Label>
                                 <Input
                                    id="phone"
                                    required
                                    inputMode="tel"
                                    value={form.phone}
                                    onChange={(event) => {
                                       setForm({
                                          ...form,
                                          phone: event.target.value,
                                       })
                                    }}
                                 />
                              </div>
                              <div className="space-y-1">
                                 <Label htmlFor="postalCode">
                                    {t('postalCodeLabel')}
                                 </Label>
                                 <Input
                                    id="postalCode"
                                    required
                                    inputMode="numeric"
                                    value={form.postalCode}
                                    onChange={(event) => {
                                       setForm({
                                          ...form,
                                          postalCode: event.target.value,
                                       })
                                    }}
                                 />
                              </div>
                           </div>
                           <Button type="submit" disabled={savingAddress}>
                              {savingAddress ? t('saving') : t('saveAddress')}
                           </Button>
                        </form>
                     )}
                  </CardContent>
               </Card>

               <Card>
                  <CardHeader>
                     <h2 className="font-bold">{t('shippingMethodTitle')}</h2>
                  </CardHeader>
                  <CardContent className="space-y-3">
                     {sectionState === 'loading' && (
                        <p className="text-sm text-muted-foreground">
                           {t('checkingShipping')}
                        </p>
                     )}
                     {sectionState === 'failed' && (
                        <p role="alert" className="text-sm text-destructive">
                           {t('shippingUnavailableAlert')}
                        </p>
                     )}
                     {sectionState === 'none' && (
                        <p className="text-sm text-muted-foreground">
                           {t('noShippingDefined')}
                        </p>
                     )}
                     {sectionState === 'list' &&
                        shippingMethods.map((method) => (
                           <label
                              key={method.id}
                              className={`flex items-start gap-3 rounded-lg border p-3 ${method.available ? 'cursor-pointer' : 'opacity-50'}`}
                           >
                              <input
                                 type="radio"
                                 name="shipping-method"
                                 value={method.id}
                                 checked={selectedShippingMethod === method.id}
                                 disabled={!method.available}
                                 onChange={() => {
                                    setSelectedShippingMethod(method.id)
                                 }}
                                 className="mt-1"
                              />
                              <span className="min-w-0 flex-1 space-y-1 text-sm">
                                 <span className="block font-semibold">
                                    {method.title}
                                 </span>
                                 {method.description && (
                                    <span className="block text-muted-foreground">
                                       {method.description}
                                    </span>
                                 )}
                                 <span className="block text-muted-foreground">
                                    {methodNote(method)}
                                 </span>
                              </span>
                           </label>
                        ))}
                     {sectionState === 'blocked' && (
                        <p className="text-sm text-muted-foreground">
                           {t('noShippingForCity')}
                        </p>
                     )}
                  </CardContent>
               </Card>
            </div>

            <Card className="md:col-span-1">
               <CardHeader>
                  <h2 className="font-bold">{t('summaryTitle')}</h2>
               </CardHeader>
               <CardContent className="space-y-4">
                  <div className="space-y-3">
                      {(cart.items as readonly CartLine[]).map((item) => (
                         <div
                            /* Two variants of one product are two summary
                               lines — key by product+variant. */
                            key={`${item.productId}:${item.variantId ?? ''}`}
                            className="flex justify-between gap-3 text-sm"
                         >
                            <span>
                               {item.variant?.title
                                  ? `${item.product.title} — ${item.variant.title}`
                                  : item.product.title}{' '}
                               × {money.format(item.count)}
                            </span>
                            <span className="whitespace-nowrap">
                               {toman(
                                  item.count * lineUnitSale(item).price
                               )}
                            </span>
                         </div>
                      ))}
                  </div>
                  <div className="space-y-2 border-t pt-3 text-sm">
                     <div className="space-y-1">
                        <Label htmlFor="discountCode">
                           {t('discountCodeLabel')}
                        </Label>
                        <Input
                           id="discountCode"
                           value={discountCode}
                           onChange={(event) => {
                              setDiscountCode(event.target.value)
                           }}
                           placeholder={t('discountCodePlaceholder')}
                           autoComplete="off"
                        />
                        <p className="text-xs text-muted-foreground">
                           {t('discountCodeHint')}
                        </p>
                     </div>
                     <div className="flex justify-between">
                        <span>{t('itemsSubtotal')}</span>
                        <span>{toman(totals.subtotal)}</span>
                     </div>
                     <div className="flex justify-between">
                        <span>{t('productsDiscount')}</span>
                        <span>{toman(totals.productDiscount)}</span>
                     </div>
                     <div className="flex justify-between">
                        <span>{t('shippingCost')}</span>
                        <span>{toman(totals.shipping)}</span>
                     </div>
                     <div className="flex justify-between">
                        <span>{storeSettings.taxLabel}</span>
                        <span>{toman(totals.tax)}</span>
                     </div>
                     <div className="flex justify-between font-bold">
                        <span>{t('approxTotal')}</span>
                        <span>{toman(totals.payable)}</span>
                     </div>
                     <p className="text-xs text-muted-foreground">
                        {t('serverRevalidationHint')}
                     </p>
                  </div>
                  <Button
                     className="w-full"
                     onClick={() => {
                        void submitOrder()
                     }}
                     disabled={
                        submitting ||
                        paymentPending ||
                        !selectedAddress ||
                        shippingLoading ||
                        shippingLoadFailed ||
                        (shippingMethods.length > 0 && !selectedShippingMethod)
                     }
                  >
                     {submitLabel(submitting, paymentPending)}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                     {t('postPaymentHint')}
                  </p>
                  {/* The customer must be able to read the delivery and return
                      terms before paying, not only after an email arrives. */}
                  <p className="text-xs leading-6 text-muted-foreground">
                     {t.rich('policyAgreement', {
                        terms: (chunks) => (
                           <Link
                              className="text-primary hover:underline"
                              href="/terms"
                           >
                              {chunks}
                           </Link>
                        ),
                        returns: (chunks) => (
                           <Link
                              className="text-primary hover:underline"
                              href="/returns"
                           >
                              {chunks}
                           </Link>
                        ),
                        shipping: (chunks) => (
                           <Link
                              className="text-primary hover:underline"
                              href="/shipping"
                           >
                              {chunks}
                           </Link>
                        ),
                     })}
                  </p>
               </CardContent>
            </Card>
         </div>
      </div>
   )
}
