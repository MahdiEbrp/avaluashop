import { FakeGatewayPanel } from '@/components/store/fake-gateway-panel'
import { formatter } from '@/lib/utils'
import { resolvePaymentAdapter } from '@/lib/providers/payment'
import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'
import { notFound } from 'next/navigation'

const t = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'fakeGateway',
})

/**
 * The fake gateway's page.
 *
 * `notFound()` — not an error page — when the shop's active provider is not the
 * fake: on a live shop this route does not exist, and saying so is the honest
 * answer to someone who guessed the URL.
 */
interface FakeGatewayPageProps {
   readonly searchParams: Promise<{
      token?: string
      order?: string
      amount?: string
   }>
}

export default async function FakeGatewayPage({
   searchParams,
}: Readonly<FakeGatewayPageProps>) {
   const params = await searchParams
   const resolved = await resolvePaymentAdapter()

   if (!params.token || resolved?.adapter.code !== 'fake') notFound()

   const amountRial = Number(params.amount)
   /* Toman is what the customer reads and what the order stores; the gateway
      carries Rial. Formatting the Rial figure straight through would show a
      number ten times the order. */
   const amountLabel = Number.isFinite(amountRial)
      ? formatter.format(Math.round(amountRial / 10))
      : t('amountUnknown')

   return (
      <main className="bg-background min-h-[60vh] py-10" dir="rtl">
         <h1 className="text-center text-2xl font-semibold">{t('title')}</h1>
         <FakeGatewayPanel
            token={params.token}
            orderNumber={params.order ?? '—'}
            amountLabel={amountLabel}
         />
      </main>
   )
}
