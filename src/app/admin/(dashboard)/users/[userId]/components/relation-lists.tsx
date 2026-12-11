'use client'

import { useTranslations } from 'next-intl'

/**
 * The three read-only tabs on a customer's file: addresses, payments, reviews.
 *
 * They are one component because they are one problem — a list of rows loaded
 * on a tab, with an empty state that says *which* empty it is. The alternative,
 * three near-identical files, is how the empty state of one of them ends up
 * saying «مشتری سفارشی ندارد» on the reviews tab.
 *
 * Nothing here edits. An address is edited by the customer on the storefront;
 * a payment is what the gateway reported and is not ours to change; a review is
 * the customer's words. The pane's job is to let an operator *see* what the
 * customer sees, so a support call can be answered without impersonating them.
 */
export interface AddressRow {
   id: string
   address: string
   city: string
   postalCode: string
   phone: string
   createdAt: Date | string
}

export interface PaymentRow {
   id: string
   number: number
   payable: number
   isSuccessful: boolean
   status: string
   refId: string
   createdAt: Date | string
}

export interface ReviewRow {
   id: string
   rating: number
   text: string
   product: { title: string } | null
   createdAt: Date | string
}

const money = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 })
const date = new Intl.DateTimeFormat('fa-IR', {
   year: 'numeric',
   month: '2-digit',
   day: '2-digit',
})

const asDate = (value: Date | string) =>
   typeof value === 'string' ? new Date(value) : value

export function AddressList({ rows }: Readonly<{ rows: AddressRow[] }>) {
   const t = useTranslations('adminUsers')
   if (rows.length === 0) return <Empty>{t('addressesEmpty')}</Empty>

   return (
      <ul className="divide-y divide-border rounded-xl border border-border">
         {rows.map((row) => (
            <li key={row.id} className="space-y-1 p-3 text-sm">
               <p className="font-medium">{row.address}</p>
               <p className="text-xs text-muted-foreground">
                  {t('addressMeta', {
                     city: row.city,
                     postal: row.postalCode || '—',
                  })}
               </p>
               <p className="text-xs tabular-nums text-muted-foreground">
                  {row.phone} · {date.format(asDate(row.createdAt))}
               </p>
            </li>
         ))}
      </ul>
   )
}

export function PaymentList({ rows }: Readonly<{ rows: PaymentRow[] }>) {
   const t = useTranslations('adminUsers')
   if (rows.length === 0) return <Empty>{t('paymentsEmpty')}</Empty>

   return (
      <ul className="divide-y divide-border rounded-xl border border-border">
         {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 p-3 text-sm">
               <span className="font-medium tabular-nums">
                  {money.format(row.payable)} {t('currencyUnit')}
               </span>
               {/* The status is the gateway's word, not ours; it is shown
                  verbatim rather than mapped, because a translation that
                  disagrees with the provider's report is worse than an
                  untranslated one. */}
               <span className="text-xs text-muted-foreground">{row.status}</span>
               <span className="text-xs text-muted-foreground">
                  {t('paymentRef', { ref: row.refId })}
               </span>
               <span className="ms-auto text-xs tabular-nums text-muted-foreground">
                  {date.format(asDate(row.createdAt))}
               </span>
            </li>
         ))}
      </ul>
   )
}

export function ReviewList({ rows }: Readonly<{ rows: ReviewRow[] }>) {
   const t = useTranslations('adminUsers')
   if (rows.length === 0) return <Empty>{t('reviewsEmpty')}</Empty>

   return (
      <ul className="divide-y divide-border rounded-xl border border-border">
         {rows.map((row) => (
            <li key={row.id} className="space-y-1 p-3 text-sm">
               <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{row.product?.title ?? '—'}</span>
                  <span className="text-xs tabular-nums text-tone-warning">
                     {t('reviewRating', { rating: money.format(row.rating) })}
                  </span>
                  <span className="ms-auto text-xs tabular-nums text-muted-foreground">
                     {date.format(asDate(row.createdAt))}
                  </span>
               </div>
               <p className="text-xs leading-relaxed text-muted-foreground">
                  {row.text}
               </p>
            </li>
         ))}
      </ul>
   )
}

function Empty({ children }: Readonly<{ children: React.ReactNode }>) {
   return (
      <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
         {children}
      </p>
   )
}
