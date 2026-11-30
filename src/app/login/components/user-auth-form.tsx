'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getLocalCart, writeLocalCart } from '@/lib/cart'
import { toLatinDigits } from '@/lib/digits'
import { safeNextPath } from '@/lib/site-url'
import { cn, isVariableValid } from '@/lib/utils'
import { isEmailValid, isIranianPhoneNumberValid } from '@/lib/validators'
import { Loader, MailIcon, SmartphoneIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import * as React from 'react'

type UserAuthFormProps = React.HTMLAttributes<HTMLDivElement>

const OTP_LENGTH = 6

/* The contact details and the code live in component state, never in the URL.
   A query string ends up in browser history, server logs and Referer headers.
   Only the login method (email or phone) stays in the URL. */
export function UserAuthForm({
   className,
   ...props
}: Readonly<UserAuthFormProps>) {
   const t = useTranslations('auth')
   const [isLoading, setIsLoading] = React.useState<boolean>(false)
   const [fetchedOTP, setFetchedOTP] = React.useState<boolean>(false)
   const [email, setEmail] = React.useState('')
   const [phone, setPhone] = React.useState('')
   const [otp, setOtp] = React.useState('')

   return (
      <div className={cn('grid gap-6', className)} {...props}>
         {fetchedOTP ? (
            <VerifyComponents
               isLoading={isLoading}
               setIsLoading={setIsLoading}
               email={email}
               phone={phone}
               otp={otp}
               setOtp={setOtp}
            />
         ) : (
            <TryComponents
               isLoading={isLoading}
               setIsLoading={setIsLoading}
               setFetchedOTP={setFetchedOTP}
               email={email}
               setEmail={setEmail}
               phone={phone}
               setPhone={setPhone}
            />
         )}
         {/* Switching method mid-verification would send the code to the
             wrong endpoint with an empty contact, so the switch is only
             offered before a code has been requested. */}
         {!fetchedOTP && (
            <>
               <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                     <span className="w-full border-t" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                     <span className="bg-background px-2 text-muted-foreground">
                        {t('orContinueWith')}
                     </span>
                  </div>
               </div>
               <ChangeMethodButton isLoading={isLoading} />
            </>
         )}
      </div>
   )
}

type ChangeMethodButtonProps = Readonly<{
   isLoading: boolean
}>

function ChangeMethodButton({ isLoading }: ChangeMethodButtonProps) {
   const t = useTranslations('auth')
   const router = useRouter()
   const pathname = usePathname()
   const searchParams = useSearchParams()
   const method = searchParams.get('method')

   function changeMethod() {
      /* Only the method lives in the URL, so the query is always just this one
         parameter. */
      const query = new URLSearchParams({
         method: method === 'phone' ? 'email' : 'phone',
      }).toString()

      router.replace(`${pathname}?${query}`, {
         scroll: false,
      })
   }

   if (method === 'phone')
      return (
         <Button onClick={changeMethod} disabled={isLoading} type="button">
            {isLoading ? (
               <Loader className="me-2 h-4 animate-spin" />
            ) : (
               <MailIcon className="me-2 h-4" />
            )}
            {t('email')}
         </Button>
      )

   return (
      <Button onClick={changeMethod} disabled={isLoading} type="button">
         {isLoading ? (
            <Loader className="me-2 h-4 animate-spin" />
         ) : (
            <SmartphoneIcon className="me-2 h-4" />
         )}
         {t('phone')}
      </Button>
   )
}

type TryComponentsProps = Readonly<{
   isLoading: boolean
   setIsLoading: React.Dispatch<React.SetStateAction<boolean>>
   setFetchedOTP: React.Dispatch<React.SetStateAction<boolean>>
   email: string
   setEmail: React.Dispatch<React.SetStateAction<string>>
   phone: string
   setPhone: React.Dispatch<React.SetStateAction<string>>
}>

function TryComponents({
   isLoading,
   setIsLoading,
   setFetchedOTP,
   email,
   setEmail,
   phone,
   setPhone,
}: TryComponentsProps) {
   const t = useTranslations('auth')
   const searchParams = useSearchParams()
   const method = searchParams.get('method')

   async function onSubmitEmail() {
      try {
         setIsLoading(true)

         const response = await fetch('/api/auth/otp/email/try', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
            cache: 'no-store',
         })

         if (response.ok) {
            setFetchedOTP(true)
         }

         setIsLoading(false)
      } catch (error) {
         console.error({ error })
      }
   }

   async function onSubmitPhone() {
      try {
         setIsLoading(true)

         const response = await fetch('/api/auth/otp/phone/try', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone }),
            cache: 'no-store',
         })

         if (response.ok) {
            setFetchedOTP(true)
         }

         setIsLoading(false)
      } catch (error) {
         console.error({ error })
      }
   }

   if (method === 'phone')
      return (
         <>
            <div className="grid gap-1">
               <Label variant="subtle" htmlFor="phone">
                  {t('phone')}
               </Label>
               <Input
                  id="phone"
                  dir="ltr"
                  className="text-start"
                  placeholder="+989123456789"
                  type="tel"
                  inputMode="tel"
                  autoCapitalize="none"
                  autoComplete="tel"
                  autoCorrect="off"
                  value={phone}
                  disabled={isLoading}
                  onChange={(event) => {
                     setPhone(toLatinDigits(event.target.value).trim())
                  }}
                  required
               />
               {isVariableValid(phone) && !isIranianPhoneNumberValid(phone) && (
                  <p className="mt-2 text-sm text-destructive">
                     {t('invalidPhone')}
                  </p>
               )}
            </div>
            <Button
               onClick={() => {
                  void onSubmitPhone()
               }}
               disabled={isLoading || !isIranianPhoneNumberValid(phone)}
            >
               {isLoading && <Loader className="me-2 h-4 animate-spin" />}
               {t('loginWithPhone')}
            </Button>
         </>
      )

   return (
      <>
         <div className="grid gap-1">
            <Label variant="subtle" htmlFor="email">
               {t('email')}
            </Label>
            <Input
               id="email"
               dir="ltr"
               className="text-start"
               placeholder="name@example.com"
               type="email"
               autoCapitalize="none"
               autoComplete="email"
               autoCorrect="off"
               value={email}
               disabled={isLoading}
               onChange={(event) => {
                  setEmail(event.target.value.trim())
               }}
               required
            />
         </div>
         <Button
            onClick={() => {
               void onSubmitEmail()
            }}
            disabled={isLoading || !isEmailValid(email)}
         >
            {isLoading && <Loader className="me-2 h-4 animate-spin" />}
            {t('loginWithEmail')}
         </Button>
      </>
   )
}

type VerifyComponentsProps = Readonly<{
   isLoading: boolean
   setIsLoading: React.Dispatch<React.SetStateAction<boolean>>
   email: string
   phone: string
   otp: string
   setOtp: React.Dispatch<React.SetStateAction<string>>
}>

function VerifyComponents({
   isLoading,
   setIsLoading,
   email,
   phone,
   otp,
   setOtp,
}: VerifyComponentsProps) {
   const t = useTranslations('auth')
   const searchParams = useSearchParams()
   const method = searchParams.get('method')
   /* `next` is attacker-controllable (it arrives in a URL), hence the guard. */
   const nextParam = searchParams.get('next')

   async function onVerifyOTP() {
      try {
         setIsLoading(true)

         const response = await fetch(
            method === 'phone'
               ? '/api/auth/otp/phone/verify'
               : '/api/auth/otp/email/verify',
            {
               method: 'POST',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify({
                  email,
                  phone,
                  OTP: otp,
                  /* Hand the guest cart to the server so it survives sign-in,
                     then clear the copy on this device. */
                  cart: getLocalCart(),
               }),
               cache: 'no-store',
            }
         )

         if (response.ok) {
            writeLocalCart({ items: [] })
            /* Return the shopper to where they were sent from (the cart sends
               them here with `next=/checkout`), never to an off-site URL. */
            const next = safeNextPath(nextParam)
            globalThis.location.assign(
               new URL(next, globalThis.location.origin).toString()
            )
         }
      } catch (error) {
         console.error({ error })
      } finally {
         setIsLoading(false)
      }
   }

   return (
      <>
         <div className="grid gap-1">
            <Label variant="subtle" htmlFor="otp">
               {t('otpLabel')}
            </Label>
            <Input
               id="otp"
               dir="ltr"
               className="text-start"
               placeholder="123456"
               inputMode="numeric"
               autoComplete="one-time-code"
               maxLength={OTP_LENGTH}
               value={otp}
               disabled={isLoading}
               onChange={(event) => {
                  setOtp(
                     toLatinDigits(event.target.value).replaceAll(/\D/g, '')
                  )
               }}
               required
            />
         </div>
         <Button
            onClick={() => {
               void onVerifyOTP()
            }}
            disabled={isLoading || otp.length !== OTP_LENGTH}
         >
            {isLoading && <Loader className="me-2 h-4 animate-spin" />}
            {t('verifyAndLogin')}
         </Button>
      </>
   )
}
