import { absoluteUrl } from '@/lib/site-url'
import messages from '@/message/fa.json'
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
import { createTranslator } from 'next-intl'
import * as React from 'react'

interface VercelInviteUserEmailProps {
   orderNum?: string
   payable?: string
   id?: string
}

const baseUrl = process.env.VERCEL_URL
   ? `https://${process.env.VERCEL_URL}`
   : ''

const emailT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'emails',
})

export const VercelInviteUserEmail = ({
   orderNum = '0',
   payable = '0',
   id = emailT('defaultBrandName'),
}: VercelInviteUserEmailProps) => {
   const previewText = emailT('orderPreview', { orderNum, payable })
   /* Absolute, canonical link: `process.env.NEXT_PUBLIC_URL + ...` produced
      `undefined/orders/1` whenever the variable was unset. */
   const orderLink = absoluteUrl(`/profile/orders/${id}`)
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
                        alt={emailT('defaultBrandName')}
                        className="my-0 mx-auto"
                     />
                  </Section>
                  <Heading className="text-black text-[24px] font-normal text-center p-0 my-[30px] mx-0">
                     {emailT('orderHeading')}
                  </Heading>
                  <Text className="text-black text-[14px] leading-[24px]">
                     {emailT('orderGreeting')}
                  </Text>
                  <Text className="text-black text-[14px] leading-[24px]">
                     {emailT('orderSummary', { orderNum, payable })}
                  </Text>

                  <Section className="text-center mt-[32px] mb-[32px] ">
                     <Button
                        className="px-20 py-12 bg-[#000000] rounded text-white text-[12px] font-semibold no-underline text-center"
                        href={orderLink}
                     >
                        {emailT('viewOrder')}
                     </Button>
                  </Section>
                  <Text className="text-black text-[14px] leading-[24px]">
                     {emailT('orCopyLink')}{' '}
                     <Link
                        href={orderLink}
                        className="text-blue-600 no-underline"
                     >
                        {orderLink}
                     </Link>
                  </Text>
                  <Hr className="border border-solid border-[#eaeaea] my-[26px] mx-0 w-full" />
                  <Text className="text-[#666666] text-[12px] leading-[24px]">
                     {emailT('securityNotice')}
                  </Text>
               </Container>
            </Body>
         </Tailwind>
      </Html>
   )
}

export default VercelInviteUserEmail
