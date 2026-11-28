import {
   Body,
   Container,
   Head,
   Heading,
   Hr,
   Html,
   Preview,
   Tailwind,
   Text,
} from '@react-email/components'
import React from 'react'

interface VercelInviteUserEmailProps {
   name?: string
   code?: string
}

export default function Verification({
   name = 'آوالونا شاپ',
   code = ``,
}: Readonly<VercelInviteUserEmailProps>) {
   const previewText = `کد تأیید ورود به حساب کاربری`

   return (
      <Html lang="fa" dir="rtl">
         <Head />
         <Preview>{previewText}</Preview>
         <Tailwind>
            <Body className="my-auto mx-auto w-full max-w-lg">
               <Container className="border border-solid border-neutral-500/25 rounded mx-auto p-6">
                  <Heading className="mt-0">{name}</Heading>
                  <Text>
                     برای اطمینان از تعلق این نشانی ایمیل به حساب کاربری شما، کد
                     زیر ارسال شده است.
                  </Text>
                  <div className="w-3/4 bg-neutral-500/5 border border-solid border-neutral-400/25 rounded-lg px-6">
                     <pre className="text-base">{code}</pre>
                  </div>
                  <Text>
                     کد تأیید شما در بالا درج شده است. آن را در پنجره باز مرورگر
                     خود وارد کنید تا وارد حساب شوید. اگر شما درخواست ورود ثبت
                     نکرده‌اید، این ایمیل را نادیده بگیرید.
                  </Text>
                  <Hr className="border border-solid border-neutral-500/25 my-4 mx-0 w-full" />
                  <Text className="text-xs text-center mx-auto text-muted-foreground/75">
                     © {new Date().getFullYear()} {name}. تمامی حقوق محفوظ است.
                  </Text>
               </Container>
            </Body>
         </Tailwind>
      </Html>
   )
}
