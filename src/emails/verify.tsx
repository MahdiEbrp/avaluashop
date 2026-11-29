import messages from '@/message/fa.json'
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
import { getYear } from 'date-fns-jalali'
import { createTranslator } from 'next-intl'
import React from 'react'

interface VercelInviteUserEmailProps {
   name?: string
   code?: string
}

const emailT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'emails',
})

export default function Verification({
   name = emailT('defaultBrandName'),
   code = ``,
}: Readonly<VercelInviteUserEmailProps>) {
   const previewText = emailT('verifyPreview')

   return (
      <Html lang="fa" dir="rtl">
         <Head />
         <Preview>{previewText}</Preview>
         <Tailwind>
            <Body className="my-auto mx-auto w-full max-w-lg">
               <Container className="border border-solid border-neutral-500/25 rounded mx-auto p-6">
                  <Heading className="mt-0">{name}</Heading>
                  <Text>{emailT('verifyIntro')}</Text>
                  <div className="w-3/4 bg-neutral-500/5 border border-solid border-neutral-400/25 rounded-lg px-6">
                     <pre className="text-base">{code}</pre>
                  </div>
                  <Text>{emailT('verifyOutro')}</Text>
                  <Hr className="border border-solid border-neutral-500/25 my-4 mx-0 w-full" />
                  <Text className="text-xs text-center mx-auto text-muted-foreground/75">
                     {emailT('copyright', {
                        year: String(getYear(new Date())),
                        name,
                     })}
                  </Text>
               </Container>
            </Body>
         </Tailwind>
      </Html>
   )
}
