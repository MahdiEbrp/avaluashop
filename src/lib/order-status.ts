import messages from '@/message/fa.json'
import { createTranslator } from 'next-intl'

export const ORDER_STATUSES = [
   'PendingPayment',
   'Processing',
   'Shipped',
   'Delivered',
   'ReturnProcessing',
   'ReturnCompleted',
   'Cancelled',
   'RefundProcessing',
   'RefundCompleted',
   'Denied',
] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

const statusT = createTranslator({
   locale: 'fa',
   messages,
   namespace: 'orderStatus',
})

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
   PendingPayment: statusT('PendingPayment'),
   Processing: statusT('Processing'),
   Shipped: statusT('Shipped'),
   Delivered: statusT('Delivered'),
   ReturnProcessing: statusT('ReturnProcessing'),
   ReturnCompleted: statusT('ReturnCompleted'),
   Cancelled: statusT('Cancelled'),
   RefundProcessing: statusT('RefundProcessing'),
   RefundCompleted: statusT('RefundCompleted'),
   Denied: statusT('Denied'),
}

/**
 * Payment, cancellation and refund states are controlled by their own
 * verified workflows. This admin workflow only advances physical fulfilment.
 */
export function getNextOrderStatuses(status: string): OrderStatus[] {
   switch (status) {
      case 'Processing': {
         return ['Shipped']
      }
      case 'Shipped': {
         return ['Delivered']
      }
      default: {
         return []
      }
   }
}

export function canTransitionOrderStatus(
   current: string,
   next: OrderStatus
): boolean {
   return getNextOrderStatuses(current).includes(next)
}
