'use client'
import { Button } from '@/components/admin/ui/button'
import { Input } from '@/components/admin/ui/input'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

export default function ResetPasswordPage() {
   const [token, setToken] = useState('')
   const initialized = useRef(false)
   const [password, setPassword] = useState('')
   const [confirmation, setConfirmation] = useState('')
   const [busy, setBusy] = useState(false)
   const [message, setMessage] = useState('')
   const [success, setSuccess] = useState(false)
   useEffect(() => {
      if (initialized.current) return
      initialized.current = true
      setToken(globalThis.location.hash.slice(1))
      globalThis.history.replaceState(null, '', globalThis.location.pathname)
   }, [])
   async function submit(event: React.SubmitEvent<HTMLFormElement>) {
      event.preventDefault()
      setMessage('')
      setBusy(true)
      try {
         const response = await fetch('/api/admin/auth/reset-password', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ token, password, confirmation }),
         })
         if (!response.ok) throw new Error('reset failed')
         setSuccess(true)
         setPassword('')
         setConfirmation('')
         setToken('')
      } catch {
         setMessage(
            'بازنشانی انجام نشد. رمز باید دست‌کم ۱۲ نویسه باشد و پیوند معتبر باشد.'
         )
      } finally {
         setBusy(false)
      }
   }
   return (
      <main className="mx-auto max-w-lg space-y-4 p-6" dir="rtl">
         <h1 className="text-xl font-bold">بازنشانی رمز مدیریت</h1>
         {success ? (
            <p role="status">رمز عبور تغییر کرد. اکنون می‌توانید وارد شوید.</p>
         ) : (
            <form
               className="space-y-4"
               onSubmit={(event) => {
                  void submit(event)
               }}
            >
               <label htmlFor="password" className="block space-y-1">
                  <span>رمز عبور جدید</span>
                  <Input
                     required
                     id="password"
                     type="password"
                     autoComplete="new-password"
                     minLength={12}
                     maxLength={128}
                     value={password}
                     onChange={(event) => {
                        setPassword(event.target.value)
                     }}
                  />
               </label>
               <label htmlFor="confirmation" className="block space-y-1">
                  <span>تکرار رمز عبور</span>
                  <Input
                     required
                     id="confirmation"
                     type="password"
                     autoComplete="new-password"
                     minLength={12}
                     maxLength={128}
                     value={confirmation}
                     onChange={(event) => {
                        setConfirmation(event.target.value)
                     }}
                  />
               </label>
               {message && <p role="alert">{message}</p>}
               <Button type="submit" disabled={busy || !token}>
                  ذخیره رمز جدید
               </Button>
            </form>
         )}
         <Link className="text-primary underline" href="/admin/login">
            بازگشت به ورود
         </Link>
      </main>
   )
}
