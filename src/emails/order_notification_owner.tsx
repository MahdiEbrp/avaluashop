import {
   Body,
   Button,
   Container,
   Head,
   Heading,
   Hr,
   Html,
   Img,
   Link,
   Preview,
   Section,
   Tailwind,
   Text,
} from '@react-email/components'
import * as React from 'react'

interface VercelInviteUserEmailProps {
   orderNum?: string
   payable?: string
   id?: string
}

const baseUrl = process.env.VERCEL_URL
   ? `https://${process.env.VERCEL_URL}`
   : ''

export const VercelInviteUserEmail = ({
   orderNum = '0',
   payable = '0',
   id = 'آوالونا شاپ',
}: VercelInviteUserEmailProps) => {
   const previewText = `سفارش شماره #${orderNum} به مبلغ ${payable} تومان ثبت شد.`
   const orderLink = process.env.NEXT_PUBLIC_URL + `/orders/${id}`
   return (
      <Html lang="fa" dir="rtl">
         <Head />
         <Preview>{previewText}</Preview>
         <Tailwind>
            <Body className="bg-white my-auto mx-auto font-sans">
               <Container className="border border-solid border-[#eaeaea] rounded my-[40px] mx-auto p-[20px] w-[465px]">
                  <Section className="mt-[32px]">
                     <Img
                        src={`${baseUrl}/static/vercel-logo.png`}
                        width="40"
                        height="37"
                        alt="آوالونا شاپ"
                        className="my-0 mx-auto"
                     />
                  </Section>
                  <Heading className="text-black text-[24px] font-normal text-center p-0 my-[30px] mx-0">
                     ثبت سفارش جدید
                  </Heading>
                  <Text className="text-black text-[14px] leading-[24px]">
                     سلام!
                  </Text>
                  <Text className="text-black text-[14px] leading-[24px]">
                     سفارش شماره #{orderNum} به مبلغ {payable} تومان در فروشگاه
                     ثبت شد.
                  </Text>

                  <Section className="text-center mt-[32px] mb-[32px] ">
                     <Button
                        className="px-20 py-12 bg-[#000000] rounded text-white text-[12px] font-semibold no-underline text-center"
                        href={orderLink}
                     >
                        مشاهده سفارش
                     </Button>
                  </Section>
                  <Text className="text-black text-[14px] leading-[24px]">
                     یا این نشانی را در مرورگر خود باز کنید:{' '}
                     <Link
                        href={orderLink}
                        className="text-blue-600 no-underline"
                     >
                        {orderLink}
                     </Link>
                  </Text>
                  <Hr className="border border-solid border-[#eaeaea] my-[26px] mx-0 w-full" />
                  <Text className="text-[#666666] text-[12px] leading-[24px]">
                     اگر این پیام برای شما آشنا نیست، می‌توانید این ایمیل را
                     نادیده بگیرید. در صورت نیاز به بررسی امنیت حساب خود، به
                     همین ایمیل پاسخ دهید.
                  </Text>
               </Container>
            </Body>
         </Tailwind>
      </Html>
   )
}

export default VercelInviteUserEmail
