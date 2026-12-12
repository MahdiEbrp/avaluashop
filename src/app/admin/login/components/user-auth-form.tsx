'use client'

import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import { Label } from '@/components/admin/ui/label'
import { toLatinDigits } from '@/lib/digits'
import { cn } from '@/lib/utils'
import { isEmailValid } from '@/lib/validators'
import { Loader } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

type UserAuthFormProps = React.HTMLAttributes<HTMLDivElement>

const OTP_LENGTH = 6

/* Both doors end at the same place: an admin session cookie issued by the
   server and a redirect into the panel. */
function enterAdminPanel() {
   globalThis.location.assign(
      new URL('/admin', globalThis.location.origin).toString()
   )
}

/* Admin sign-in has two doors onto the same session: e-mail + password (set by
   the install wizard) and e-mail + OTP (the original flow, unchanged). The
   storefront form is not reused here: it posts to the customer endpoints and
   would create a customer record for an admin. */
export function UserAuthForm({
   className,
   ...props
}: Readonly<UserAuthFormProps>) {
   const t = useTranslations('adminAuth')
   const [method, setMethod] = React.useState<'password' | 'otp'>('password')
   const [step, setStep] = React.useState<'email' | 'otp'>('email')
   const [email, setEmail] = React.useState('')
   const [password, setPassword] = React.useState('')
   const [otp, setOtp] = React.useState('')
   const [isLoading, setIsLoading] = React.useState(false)
   const [error, setError] = React.useState<string | null>(null)

   async function loginWithPassword() {
      setError(null)
      setIsLoading(true)

      try {
         const response = await fetch('/api/admin/auth/password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
            cache: 'no-store',
         })

         if (response.ok) {
            enterAdminPanel()
            return
         }

         setError(
            response.status === 429 ? t('tooMany') : t('invalidCredentials')
         )
      } catch {
         setError(t('network'))
      } finally {
         setIsLoading(false)
      }
   }

   async function requestOtp() {
      setError(null)
      setIsLoading(true)

      try {
         const response = await fetch('/api/admin/auth/otp/email/try', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
            cache: 'no-store',
         })

         if (!response.ok) {
            setError(
               response.status === 429 ? t('tooMany') : t('requestFailed')
            )
            return
         }

         setStep('otp')
      } catch {
         setError(t('network'))
      } finally {
         setIsLoading(false)
      }
   }

   async function verifyOtp() {
      setError(null)
      setIsLoading(true)

      try {
         const response = await fetch('/api/admin/auth/otp/email/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, OTP: otp }),
            cache: 'no-store',
         })

         if (response.ok) {
            enterAdminPanel()
            return
         }

         setError(response.status === 429 ? t('tooMany') : t('invalidCode'))
      } catch {
         setError(t('network'))
      } finally {
         setIsLoading(false)
      }
   }

   function useAnotherEmail() {
      setStep('email')
      setOtp('')
      setError(null)
   }

   /* The e-mail field is shared by both methods; only the second factor
      changes. */
   const emailField = (
      <div className="grid gap-1">
         <Label
            className="text-sm font-light text-foreground/60"
            htmlFor="email"
         >
            {t('email')}
         </Label>
         <Input
            id="email"
            dir="ltr"
            className="text-start"
            placeholder="name@example.com"
            type="email"
            inputMode="email"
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
   )

   const methodToggle = (
      <button
         type="button"
         className="text-sm text-muted-foreground underline underline-offset-4"
         onClick={() => {
            setMethod((current) =>
               current === 'password' ? 'otp' : 'password'
            )
            setStep('email')
            setPassword('')
            setOtp('')
            setError(null)
         }}
      >
         {method === 'password' ? t('loginWithOtp') : t('loginWithPassword')}
      </button>
   )

   if (method === 'password') {
      return (
         <div className={cn('grid gap-6', className)} {...props}>
            <form
               className="grid gap-4"
               onSubmit={(event) => {
                  event.preventDefault()
                  void loginWithPassword()
               }}
            >
               {emailField}
               <div className="grid gap-1">
                  <Label
                     className="text-sm font-light text-foreground/60"
                     htmlFor="password"
                  >
                     {t('passwordOrRecoveryCode')}
                  </Label>
                  <Input
                     id="password"
                     dir="ltr"
                     className="text-start"
                     type="password"
                     autoComplete="current-password"
                     value={password}
                     disabled={isLoading}
                     onChange={(event) => {
                        setPassword(event.target.value)
                     }}
                     required
                  />
               </div>
               <Button
                  type="submit"
                  disabled={
                     isLoading || !isEmailValid(email) || password.length === 0
                  }
               >
                  {isLoading && <Loader className="me-2 h-4 animate-spin" />}
                  {t('loginWithPassword')}
               </Button>
               {/* A one-time recovery code is accepted in the password field,
                  which is the only way in when the mailbox is unreachable. */}
               <p className="text-xs text-muted-foreground">
                  {t('recoveryCodeHint')}
               </p>
               {methodToggle}
            </form>
            {error && (
               <p role="alert" className="text-sm text-destructive">
                  {error}
               </p>
            )}
         </div>
      )
   }

   return (
      <div className={cn('grid gap-6', className)} {...props}>
         {step === 'email' ? (
            <form
               className="grid gap-4"
               onSubmit={(event) => {
                  event.preventDefault()
                  void requestOtp()
               }}
            >
               {emailField}
               <Button
                  type="submit"
                  disabled={isLoading || !isEmailValid(email)}
               >
                  {isLoading && <Loader className="me-2 h-4 animate-spin" />}
                  {t('requestCode')}
               </Button>
               {methodToggle}
            </form>
         ) : (
            <form
               className="grid gap-4"
               onSubmit={(event) => {
                  event.preventDefault()
                  void verifyOtp()
               }}
            >
               <div className="grid gap-1">
                  <Label
                     className="text-sm font-light text-foreground/60"
                     htmlFor="otp"
                  >
                     {t('otpLabel')}
                  </Label>
                  <Input
                     id="otp"
                     dir="ltr"
                     className="text-start tracking-normal"
                     placeholder="123456"
                     inputMode="numeric"
                     autoComplete="one-time-code"
                     maxLength={OTP_LENGTH}
                     value={otp}
                     disabled={isLoading}
                     onChange={(event) => {
                        setOtp(
                           toLatinDigits(event.target.value).replaceAll(
                              /\D/g,
                              ''
                           )
                        )
                     }}
                     required
                  />
               </div>
               <Button
                  type="submit"
                  disabled={isLoading || otp.length !== OTP_LENGTH}
               >
                  {isLoading && <Loader className="me-2 h-4 animate-spin" />}
                  {t('verifyAndLogin')}
               </Button>
               <button
                  type="button"
                  className="text-sm text-muted-foreground underline underline-offset-4"
                  onClick={useAnotherEmail}
               >
                  {t('useAnotherEmail')}
               </button>
            </form>
         )}
         {error && (
            <p role="alert" className="text-sm text-destructive">
               {error}
            </p>
         )}
      </div>
   )
}
