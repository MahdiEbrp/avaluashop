import config from '@/config/site'
import { Metadata } from 'next'
import Link from 'next/link'

import { UserAuthForm } from './components/user-auth-form'

export const metadata: Metadata = {
   title: 'ورود مدیران',
   description: 'ورود به پنل مدیریت فروشگاه آوالونا شاپ.',
}

export default function AuthenticationPage() {
   return (
      <div className="container relative h-screen flex-col items-center justify-center md:grid lg:max-w-none lg:grid-cols-2 lg:px-0">
         <div className="relative hidden h-full flex-col bg-muted p-10 border-e lg:flex">
            <div className="absolute inset-0 bg-brand-ink" />
            <Link
               href="/"
               className="relative z-20 flex items-center text-lg font-medium"
            >
               <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="me-2 h-6 w-6"
               >
                  <path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3" />
               </svg>
               {config.name}
            </Link>
         </div>
         <div className="p-8">
            <div className="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-87.5">
               <div className="flex flex-col space-y-2 text-center">
                  <h1 className="text-2xl font-semibold tracking-tight">
                     ورود به پنل مدیریت
                  </h1>
                  <p className="text-sm text-muted-foreground">
                     ایمیل مدیریت خود را برای دریافت کد یک‌بارمصرف وارد کنید.
                  </p>
               </div>
               <UserAuthForm />
               <p className="px-8 text-center text-sm text-muted-foreground">
                  با ادامه این فرایند، شما با{' '}
                  <Link
                     href="/privacy"
                     className="underline underline-offset-4 hover:text-primary"
                  >
                     سیاست حریم خصوصی
                  </Link>{' '}
                  موافقت می‌کنید.
               </p>
            </div>
         </div>
      </div>
   )
}
