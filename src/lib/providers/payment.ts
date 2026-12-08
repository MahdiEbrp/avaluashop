/**
 * The payment provider seam, and the two adapters behind it.
 *
 * `tabapay.ts` keeps its exports, because the two routes that call it
 * (`POST /api/payments/tabapay` and its callback) are written against them and
 * the gateway contract is not what changed. What is new is:
 *
 *   - a `PaymentAdapter` interface both adapters satisfy;
 *   - `resolvePaymentAdapter()`, which reads the stored `mode` and picks one;
 *   - `FakePaymentAdapter`, which settles locally so a checkout can be *completed*
 *     in a shop with no reachable gateway.
 *
 * The fake is the piece that closes the loop the previous investigation opened:
 * orders sat in «در انتظار پرداخت» forever, so the paid branch of the order
 * lifecycle, the paid notification, and the dashboard revenue figure were all
 * unreachable. With it, the whole flow runs end to end.
 */
import { isFakeAllowed, type ProviderMode } from '@/lib/providers/mode'

/** What a created payment hands back to the route. */
export interface CreatedPayment {
   token: string
   paymentUrl: string
}

export interface CreatePaymentInput {
   amountRial: number
   orderNumber: number
   mobile?: string
}

/**
 * The contract every adapter satisfies.
 *
 * `verify` returns `true` paid, `false` definitively refused, and **throws** for
 * anything ambiguous. That three-way answer is deliberate and is the reason a
 * transport failure cannot release a stock reservation: only an explicit refusal
 * from the provider is a no.
 */
export interface PaymentAdapter {
   readonly code: string
   readonly name: 'tabapay' | 'fake'
   create(input: CreatePaymentInput): Promise<CreatedPayment>
   verify(input: { token: string; amountRial: number }): Promise<boolean>
}

/** The registered adapter codes. `code` in the database is one of these. */
export const PAYMENT_ADAPTER_CODES = ['tabapay', 'fake'] as const
export type PaymentAdapterCode = (typeof PAYMENT_ADAPTER_CODES)[number]

/**
 * Tabapay's per-transaction ceiling, in Rial (500,000,000 = 50,000,000 Toman).
 *
 * Exported from the seam rather than only living in the adapter because the
 * checkout needs the same number to explain why an expensive cart cannot be
 * paid, and a second copy would go stale.
 */
export const TABAPAY_MIN_RIAL = 100_000
export const TABAPAY_MAX_RIAL = 500_000_000

/** Decide whether an adapter may serve the stored mode. */
export function adapterForMode(
   code: PaymentAdapterCode,
   mode: ProviderMode,
   nodeEnv: string | undefined = process.env.NODE_ENV
): PaymentAdapterCode {
   /* A live adapter is always allowed. A fake one never is in production — see
      `isFakeAllowed`, which throws rather than falling back. */
   isFakeAllowed(`payment:${code}`, mode, nodeEnv)

   return code
}

/**
 * The adapter for a stored provider row, or `null` when nothing is usable.
 *
 * Resolution is by `code` — the stable key — never by title: titles are display
 * strings that drift ("TabaPay" vs "Tabapay"), and the previous investigation
 * found rows created by the admin panel with `code = null` that no adapter could
 * ever serve. A null `code` is therefore a configuration error, not a fallback.
 *
 * `Fake` rows are refused outside development by `isFakeAllowed`, which throws:
 * a production shop that somehow has one must fail loudly, not settle orders.
 */
export async function resolvePaymentAdapter(
   nodeEnv: string | undefined = process.env.NODE_ENV
): Promise<{ adapter: PaymentAdapter; providerId: string } | null> {
   const { default: prisma } = await import('@/lib/prisma')
   const { FakePaymentAdapter } = await import('@/lib/providers/fake-payment')
   const { TabapayPaymentAdapter } = await import(
      '@/lib/providers/tabapay-adapter'
   )

   const rows = await prisma.paymentProvider.findMany({
      where: { isActive: true, code: { not: null } },
      select: { id: true, code: true, mode: true },
      orderBy: { title: 'asc' },
   })

   for (const row of rows) {
      const code = row.code as PaymentAdapterCode

      /* `isFakeAllowed` throws in production, which is the intent: a row that
         should never be there must stop the request, not be skipped. */
      isFakeAllowed(`payment:${code}`, row.mode, nodeEnv)

      if (code === 'fake') {
         return { adapter: new FakePaymentAdapter(), providerId: row.id }
      }
      if (code === 'tabapay') {
         return { adapter: new TabapayPaymentAdapter(), providerId: row.id }
      }
   }

   return null
}
