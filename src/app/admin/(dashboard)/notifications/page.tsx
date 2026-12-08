import { AdminPageHeader } from '@/components/admin/shared/page-header'
import { readCapturedEmail, resolveEmailProvider } from '@/lib/mail'
import { readCapturedSms, resolveSmsProvider } from '@/lib/sms'
import { toFaDigits } from '@/lib/dashboard-range'
import messages from '@/message/fa.json'
import { format } from 'date-fns-jalali'
import { faIR } from 'date-fns-jalali/locale'
import { createTranslator } from 'next-intl'
import Link from 'next/link'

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
/**
 * The readable text of a message body.
 *
 * The email fake stores the whole HTML document — that is what a real send
 * carries, and truncating it at the adapter would hide the layout bugs this screen
 * exists to reveal. Rendering it raw shows `<div dir="rtl" style=…>` in the list,
 * which reads as a bug in the screen rather than as an HTML body.
 *
 * Stripped without a regex on purpose: a pattern like `/<[^>]+>/` against a body
 * an operator does not control is super-linear backtracking waiting to happen, and
 * the linter is right to refuse it. Splitting on `<` is linear and does the job.
 */
function plainText(body: string) {
   if (!body.includes('<')) return body

   const text = body
      .split('<')
      /* The first fragment is any text before the first tag; every later one
         starts inside a tag, so the tag name and attributes are dropped. */
      .map((fragment, index) => (index === 0 ? fragment : fragment.slice(fragment.indexOf('>') + 1)))
      .join(' ')
      /* An entity-encoded angle bracket is text, not markup. */
      .replaceAll('&nbsp;', ' ')
      .replaceAll('&amp;', '&')

   return text.split(/\s+/).filter(Boolean).join(' ')
}

interface AdminNotificationsPageProps {
   readonly searchParams: Promise<{ channel?: string }>
}

export default async function AdminNotificationsPage({
   searchParams,
}: Readonly<AdminNotificationsPageProps>) {
   const { channel } = await searchParams
   const shown = channel === 'sms' || channel === 'email' ? channel : null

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
   ]
      .filter((message) => shown === null || message.channel === shown)
      .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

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

         {/* Two channels, one list until it outgrew a screen: a shop that has
            just placed a dozen orders has a dozen confirmation SMS and one
            login code, and the code is the thing being looked for. */}
         <nav className="flex flex-wrap gap-2" aria-label={t('filterAria')}>
            {(
               [
                  [null, t('all')],
                  ['sms', t('onlySms')],
                  ['email', t('onlyEmail')],
               ] as const
            ).map(([value, label]) => (
               <Link
                  key={label}
                  href={value ? `?channel=${value}` : '?'}
                  aria-current={shown === value ? 'page' : undefined}
                  className={
                     shown === value
                        ? 'bg-primary text-primary-foreground rounded-md px-3 py-1.5 text-sm'
                        : 'border-border hover:bg-secondary rounded-md border px-3 py-1.5 text-sm'
                  }
               >
                  {label}
               </Link>
            ))}
         </nav>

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
                     <p className="text-sm break-words">
                        {message.channel === 'email'
                           ? plainText(message.body)
                           : message.body}
                     </p>
                  </li>
               ))}
            </ul>
         )}
      </div>
   )
}
