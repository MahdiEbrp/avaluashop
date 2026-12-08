/**
 * TabaPay, expressed as a `PaymentAdapter`.
 *
 * This is a thin wrapper and nothing more: it calls the existing
 * `createTabapayPayment` and `verifyTabapayPayment`, which keep their behaviour,
 * their amount bounds and their three-way verify semantics. The wrapper exists so
 * the route can hold "an adapter" instead of "TabaPay" — the gateway contract is
 * unchanged, and a change to it should keep going through `tabapay.ts` rather
 * than being made here.
 */
import {
   createTabapayPayment,
   verifyTabapayPayment,
} from '@/lib/payments/tabapay'
import type {
   CreatePaymentInput,
   CreatedPayment,
   PaymentAdapter,
} from '@/lib/providers/payment'

export class TabapayPaymentAdapter implements PaymentAdapter {
   readonly code = 'tabapay' as const
   readonly name = 'tabapay' as const

   async create(input: CreatePaymentInput): Promise<CreatedPayment> {
      /* The gateway's own bounds are checked inside `createTabapayPayment`; this
         wrapper deliberately does not repeat them, so there is one rule. */
      return await createTabapayPayment(input)
   }

   async verify(input: {
      token: string
      amountRial: number
   }): Promise<boolean> {
      return await verifyTabapayPayment(input)
   }
}
