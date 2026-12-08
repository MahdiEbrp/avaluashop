import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { readCapturedEmail, resolveEmailProvider } from '@/lib/mail'
import { readCapturedSms, resolveSmsProvider } from '@/lib/sms'
import { toFaDigits } from '@/lib/dashboard-range'
import messages from '@/message/fa.json'
import { format } from 'date-fns-jalali'
import { faIR } from 'date-fns-jalali/locale'
import { createTranslator } from 'next-intl'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'adminNotifications',
})

export const dynamic = 'force-dynamic'

/**
 * Everything the fake SMS and email adapters accepted.
 *
 * This screen is the reason the fakes exist. A login code that was "sent" has to
 * be readable by whoever is testing the shop — otherwise the flow can be driven
 * only by reading the database, which is exactly the situation the previous
 * investigation had to brute-force its way out of.
 *
 * Both channels are shown in one list because they are read for the same reason:
 * "what did the customer actually receive?". The channel is a badge, not a
 * filter, until the list is long enough to need one.
 */
export default async function AdminNotificationsPage() {
   const [smsProvider, emailProvider, sms, email] = await Promise.all([
      resolveSmsProvider(),
      resolveEmailProvider(),
      readCapturedSms(50),
      readCapturedEmail(50),
   ])

   const messagesAll = [
      /* `subject` is normalised to null on the SMS side: the union below is read
         the same way for both channels, and a missing key would make every
         access a narrowing problem for no benefit. */
      ...sms.map((row) => ({ ...row, channel: 'sms' as const, subject: null })),
      ...email.map((row) => ({ ...row, channel: 'email' as const })),
   ].toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

   const bothFake = smsProvider.name === 'fake' && emailProvider.name === 'fake'

   return (
      <div className="space-y-5">
         <AdminPageHeader
            title={t('title')}
            description={t('description')}
         />

         <div
            className="rounded-lg border border-border bg-card p-4 text-sm"
            role="status"
         >
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
               <span className="text-muted-foreground">{t('smsAdapter')}:</span>
               <span className="font-mono">{smsProvider.name}</span>
               <span className="text-muted-foreground">
                  {t('emailAdapter')}:
               </span>
               <span className="font-mono">{emailProvider.name}</span>
            </div>
            {bothFake ? (
               <p className="text-muted-foreground mt-3">{t('fakesNote')}</p>
            ) : (
               <p className="text-muted-foreground mt-3">{t('liveNote')}</p>
            )}
         </div>

         {messagesAll.length === 0 ? (
            <div className="text-muted-foreground rounded-lg border border-dashed p-10 text-center text-sm">
               {t('empty')}
            </div>
         ) : (
            <ul className="divide-border divide-y rounded-lg border">
               {messagesAll.map((message) => (
                  <li key={message.id} className="space-y-2 p-4">
                     <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span
                           className={
                              message.channel === 'sms'
                                 ? 'bg-secondary rounded px-2 py-0.5 font-mono text-xs'
                                 : 'bg-primary/10 text-primary rounded px-2 py-0.5 font-mono text-xs'
                           }
                        >
                           {message.channel}
                        </span>
                        <span className="font-mono" dir="ltr">
                           {message.recipient}
                        </span>
                        {message.subject ? (
                           <span className="text-muted-foreground truncate">
                              {message.subject}
                           </span>
                        ) : null}
                        <time
                           className="text-muted-foreground ms-auto text-xs"
                           dateTime={message.createdAt.toISOString()}
                        >
                           {toFaDigits(
                              format(message.createdAt, 'HH:mm d MMMM', {
                                 locale: faIR,
                              })
                           )}
                        </time>
                     </div>
                     <p className="text-sm break-words">{message.body}</p>
                  </li>
               ))}
            </ul>
         )}
      </div>
   )
}
