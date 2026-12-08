/**
 * The fake gateway's payment page.
 *
 * Reachable only from `FakePaymentAdapter.create`, and only in a shop whose
 * provider row is `mode = Fake`. It is a real page because the flow it
 * demonstrates is real: the customer lands here exactly as they would on
 * TabaPay's, and pressing the button drives the same callback route the live
 * gateway returns to — which is what makes the settlement, the paid
 * notification and the revenue figure reachable end to end.
 *
 * The server component does the settling; this client component only renders the
 * two buttons and the explanation of what it is.
 */
'use client'

import { useState } from 'react'

import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'fakeGateway',
})

interface FakeGatewayPanelProps {
   readonly token: string
   readonly orderNumber: string
   readonly amountLabel: string
}

export function FakeGatewayPanel({
   token,
   orderNumber,
   amountLabel,
}: Readonly<FakeGatewayPanelProps>) {
   const [busy, setBusy] = useState<'pay' | 'cancel' | null>(null)

   /* A plain navigation, not `fetch`: the callback answers with a 303 redirect to
      `/checkout?payment=…`, and the browser has to follow it so the customer ends
      up on the confirmation the real gateway also sends them to.
      `globalThis.location` rather than `window.location` — this file also has to
      parse under the SSR environment, where `window` is not defined. */
   const go = (outcome: 'success' | 'failed') => {
      setBusy(outcome === 'success' ? 'pay' : 'cancel')
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full navigation is required: the callback's 303 must be followed by the browser, which the router cannot do
      globalThis.location.assign(
         `/api/payments/fake/callback?token=${encodeURIComponent(token)}&outcome=${outcome}`
      )
   }

   return (
      <div className="mx-auto w-full max-w-lg space-y-6 p-6">
         <div className="border-warning/40 bg-warning/10 text-warning-foreground rounded-lg border p-4 text-sm">
            {t('warning')}
         </div>

         <dl className="divide-border divide-y rounded-lg border">
            <div className="flex items-center justify-between p-4">
               <dt className="text-muted-foreground text-sm">
                  {t('orderNumber')}
               </dt>
               <dd className="font-mono">{orderNumber}</dd>
            </div>
            <div className="flex items-center justify-between p-4">
               <dt className="text-muted-foreground text-sm">
                  {t('amount')}
               </dt>
               <dd className="font-semibold">{amountLabel}</dd>
            </div>
         </dl>

         <div className="flex flex-col gap-3 sm:flex-row-reverse">
            <button
               type="button"
               onClick={() => {
                  go('success')
               }}
               disabled={busy !== null}
               className="bg-primary text-primary-foreground flex-1 rounded-md px-4 py-2.5 text-sm font-medium disabled:opacity-60"
            >
               {busy === 'pay' ? t('paying') : t('pay')}
            </button>
            <button
               type="button"
               onClick={() => {
                  go('failed')
               }}
               disabled={busy !== null}
               className="border-border hover:bg-secondary flex-1 rounded-md border px-4 py-2.5 text-sm font-medium disabled:opacity-60"
            >
               {busy === 'cancel' ? t('cancelling') : t('cancel')}
            </button>
         </div>
      </div>
   )
}
