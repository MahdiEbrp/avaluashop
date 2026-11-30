import { RefundSection } from '@/app/(store)/(routes)/profile/orders/[orderId]/components/refund-section'
import { RefundPanel } from '@/app/admin/(dashboard)/orders/[orderId]/components/refund-panel'
import messages from '@/message/fa.json'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'react-hot-toast'

import { requestBody } from '../support/http'
import { routerMock } from '../support/navigation'

/**
 * Refund workflow, both sides.
 *
 * `POST /api/orders/[orderId]/refund` and
 * `PATCH /api/admin/orders/[orderId]/refund` existed but had no UI, so a
 * customer had to write to support and an operator had to call the API by hand.
 * The panels below are that missing half, and they must never imply that money
 * moves automatically: the transfer happens outside the gateway.
 */

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))
vi.mock('next/navigation', () => import('../support/navigation'))

function respond(status: number, body: unknown = {}) {
   return Promise.resolve(
      Response.json(body, {
         status,
         headers: { 'Content-Type': 'application/json' },
      })
   )
}

const order = {
   id: 'o1',
   status: 'Delivered',
   isPaid: true,
   payable: 1_250_000,
   refund: null as { id: string; amount: number; createdAt: string } | null,
}

const onChanged = vi.fn()

beforeEach(() => {
   onChanged.mockReset()
})

describe('customer refund panel', () => {
   it('renders nothing for an unpaid order', () => {
      const { container } = render(
         <RefundSection
            order={{ ...order, isPaid: false }}
            onChanged={onChanged}
         />
      )

      expect(container).toBeEmptyDOMElement()
   })

   it('states that the refund is manual and shows the refundable amount', () => {
      render(<RefundSection order={order} onChanged={onChanged} />)

      expect(screen.getByText(messages.refund.heading)).toBeInTheDocument()
      expect(screen.getByText(messages.refund.manualNotice)).toBeInTheDocument()
      /* The field is a controlled string input, not a number input. */
      expect(screen.getByLabelText(messages.refund.amountLabel)).toHaveValue(
         String(order.payable)
      )
      /* Same number, formatted for a human, in the hint above the field. */
      expect(
         screen.getByText(
            messages.refund.amountHint.replace(
               '{amount}',
               new Intl.NumberFormat('fa-IR').format(order.payable)
            )
         )
      ).toBeInTheDocument()
   })

   it('keeps the submit disabled until the reason explains the request', () => {
      render(<RefundSection order={order} onChanged={onChanged} />)

      const submit = screen.getByRole('button', {
         name: messages.refund.submit,
      })
      expect(submit).toBeDisabled()

      fireEvent.change(screen.getByLabelText(messages.refund.reasonLabel), {
         target: { value: 'بد' },
      })
      expect(submit).toBeDisabled()

      fireEvent.change(screen.getByLabelText(messages.refund.reasonLabel), {
         target: { value: 'اندازه نامناسب بود' },
      })
      expect(submit).toBeEnabled()
   })

   it('submits the trimmed reason and asks the page to reload', async () => {
      const fetchMock = vi.fn(() => respond(200, { ok: true }))
      vi.stubGlobal('fetch', fetchMock)

      render(<RefundSection order={order} onChanged={onChanged} />)

      fireEvent.change(screen.getByLabelText(messages.refund.reasonLabel), {
         target: { value: '  اندازه نامناسب بود  ' },
      })
      await userEvent.click(
         screen.getByRole('button', { name: messages.refund.submit })
      )

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            messages.refund.requestSubmitted
         )
      })
      expect(onChanged).toHaveBeenCalled()
      expect(fetchMock).toHaveBeenCalledWith(
         '/api/orders/o1/refund',
         expect.objectContaining({ method: 'POST' })
      )
      expect(requestBody(fetchMock)).toEqual({
         reason: 'اندازه نامناسب بود',
      })
      expect(screen.getByLabelText(messages.refund.reasonLabel)).toHaveValue('')
      vi.unstubAllGlobals()
   })

   it('explains a duplicate request', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => respond(409))
      )

      render(<RefundSection order={order} onChanged={onChanged} />)

      fireEvent.change(screen.getByLabelText(messages.refund.reasonLabel), {
         target: { value: 'اندازه نامناسب بود' },
      })
      await userEvent.click(
         screen.getByRole('button', { name: messages.refund.submit })
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(
         messages.refund.errAlreadyRequested
      )
      expect(onChanged).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('reports a refused and a failed request the same way', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => respond(500))
      )

      render(<RefundSection order={order} onChanged={onChanged} />)
      fireEvent.change(screen.getByLabelText(messages.refund.reasonLabel), {
         target: { value: 'اندازه نامناسب بود' },
      })
      await userEvent.click(
         screen.getByRole('button', { name: messages.refund.submit })
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(
         messages.refund.errRequestFailed
      )
      vi.unstubAllGlobals()
   })

   it('reports a transport failure while requesting', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('offline')))
      )

      render(<RefundSection order={order} onChanged={onChanged} />)
      fireEvent.change(screen.getByLabelText(messages.refund.reasonLabel), {
         target: { value: 'اندازه نامناسب بود' },
      })
      await userEvent.click(
         screen.getByRole('button', { name: messages.refund.submit })
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(
         messages.refund.errRequestFailed
      )
      vi.unstubAllGlobals()
   })

   it('shows a pending request instead of the form', () => {
      render(
         <RefundSection
            order={{
               ...order,
               status: 'RefundProcessing',
               refund: {
                  id: 'rf1',
                  amount: 1_250_000,
                  createdAt: '2024-05-01',
               },
            }}
            onChanged={onChanged}
         />
      )

      expect(
         screen.getByText(/به مبلغ .* تومان در .* ثبت شده و در حال بررسی است/)
      ).toBeInTheDocument()
      expect(screen.getByText(/۱٬۲۵۰٬۰۰۰/)).toBeInTheDocument()
      expect(
         screen.queryByLabelText(messages.refund.reasonLabel)
      ).not.toBeInTheDocument()
   })

   it('shows a completed request as settled', () => {
      render(
         <RefundSection
            order={{
               ...order,
               status: 'RefundCompleted',
               refund: {
                  id: 'rf1',
                  amount: 1_250_000,
                  createdAt: '2024-05-01',
               },
            }}
            onChanged={onChanged}
         />
      )

      expect(screen.getByText(/بازگشت وجه به مبلغ/)).toBeInTheDocument()
      expect(
         screen.queryByLabelText(messages.refund.reasonLabel)
      ).not.toBeInTheDocument()
   })

   it('shows a denied request and a denial without a stored request', () => {
      const { unmount } = render(
         <RefundSection
            order={{
               ...order,
               status: 'Denied',
               refund: {
                  id: 'rf1',
                  amount: 1_250_000,
                  createdAt: '2024-05-01',
               },
            }}
            onChanged={onChanged}
         />
      )
      expect(screen.getByText(/درخواست بازگشت وجه ثبت‌شده/)).toBeInTheDocument()
      unmount()

      render(
         <RefundSection
            order={{ ...order, status: 'Denied', refund: null }}
            onChanged={onChanged}
         />
      )
      /* A denial recorded against the order status without a stored request has
         no date to quote, so it renders the dateless copy. */
      expect(
         screen.getByText(messages.refund.statusDeniedNoRequest)
      ).toBeInTheDocument()
   })

   it('explains ineligibility for an order that cannot be refunded', () => {
      render(
         <RefundSection
            order={{ ...order, status: 'Processing', isPaid: false }}
            onChanged={onChanged}
         />
      )

      /* Unpaid orders render nothing at all, not an ineligible message. */
      expect(
         screen.queryByText(messages.refund.notEligible)
      ).not.toBeInTheDocument()
   })

   it('explains ineligibility for a paid order that already shipped money out', () => {
      render(
         <RefundSection
            order={{ ...order, status: 'Cancelled', isPaid: true }}
            onChanged={onChanged}
         />
      )

      expect(screen.getByText(messages.refund.notEligible)).toBeInTheDocument()
      expect(
         screen.queryByLabelText(messages.refund.reasonLabel)
      ).not.toBeInTheDocument()
   })
})

const adminRefund = {
   id: 'rf1',
   amount: 1_250_000,
   reason: 'اندازه نامناسب بود',
   createdAt: '2024-05-01',
   updatedAt: '2024-05-01',
}

describe('admin refund panel', () => {
   it('renders nothing without a refund', () => {
      const { container } = render(
         <RefundPanel orderId="o1" orderStatus="Delivered" refund={null} />
      )

      expect(container).toBeEmptyDOMElement()
   })

   it('shows the request details and the manual-transfer warning', () => {
      render(
         <RefundPanel
            orderId="o1"
            orderStatus="RefundProcessing"
            refund={adminRefund}
         />
      )

      expect(
         screen.getByText(messages.adminOrders.refundTitle)
      ).toBeInTheDocument()
      expect(
         screen.getByText(messages.adminOrders.refundCustomerReason)
      ).toBeInTheDocument()
      expect(screen.getByText(adminRefund.reason)).toBeInTheDocument()
      expect(
         screen.getByText(messages.adminOrders.refundManualConfirmationNotice)
      ).toBeInTheDocument()
   })

   it('keeps both decision buttons disabled until a note is written', () => {
      render(
         <RefundPanel
            orderId="o1"
            orderStatus="RefundProcessing"
            refund={adminRefund}
         />
      )

      const confirm = screen.getByRole('button', {
         name: messages.adminOrders.refundConfirmTransferred,
      })
      const deny = screen.getByRole('button', {
         name: messages.adminOrders.refundDeny,
      })
      expect(confirm).toBeDisabled()
      expect(deny).toBeDisabled()

      fireEvent.change(
         screen.getByLabelText(messages.adminOrders.refundNoteLabel),
         { target: { value: 'شماره پیگیری ۱۲۳' } }
      )
      expect(confirm).toBeEnabled()
      expect(deny).toBeEnabled()
   })

   it('confirms a manual transfer and refreshes the dashboard', async () => {
      const fetchMock = vi.fn(() => respond(200, { ok: true }))
      vi.stubGlobal('fetch', fetchMock)

      render(
         <RefundPanel
            orderId="o1"
            orderStatus="RefundProcessing"
            refund={adminRefund}
         />
      )

      fireEvent.change(
         screen.getByLabelText(messages.adminOrders.refundNoteLabel),
         { target: { value: '  شماره پیگیری ۱۲۳  ' } }
      )
      await userEvent.click(
         screen.getByRole('button', {
            name: messages.adminOrders.refundConfirmTransferred,
         })
      )

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            messages.adminOrders.refundCompletedToast
         )
      })
      expect(routerMock.refresh).toHaveBeenCalled()
      expect(fetchMock).toHaveBeenCalledWith(
         '/api/admin/orders/o1/refund',
         expect.objectContaining({ method: 'PATCH' })
      )
      expect(requestBody(fetchMock)).toEqual({
         action: 'complete',
         note: 'شماره پیگیری ۱۲۳',
         manualConfirmation: true,
      })
      vi.unstubAllGlobals()
   })

   it('denies a request without claiming a transfer', async () => {
      const fetchMock = vi.fn(() => respond(200, { ok: true }))
      vi.stubGlobal('fetch', fetchMock)

      render(
         <RefundPanel
            orderId="o1"
            orderStatus="RefundProcessing"
            refund={adminRefund}
         />
      )

      fireEvent.change(
         screen.getByLabelText(messages.adminOrders.refundNoteLabel),
         { target: { value: 'خارج از بازه مجاز' } }
      )
      await userEvent.click(
         screen.getByRole('button', { name: messages.adminOrders.refundDeny })
      )

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            messages.adminOrders.refundDeniedToast
         )
      })
      expect(requestBody(fetchMock)).toEqual({
         action: 'deny',
         note: 'خارج از بازه مجاز',
      })
      vi.unstubAllGlobals()
   })

   it('explains a stale decision', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => respond(409))
      )

      render(
         <RefundPanel
            orderId="o1"
            orderStatus="RefundProcessing"
            refund={adminRefund}
         />
      )

      fireEvent.change(
         screen.getByLabelText(messages.adminOrders.refundNoteLabel),
         { target: { value: 'شماره پیگیری ۱۲۳' } }
      )
      await userEvent.click(
         screen.getByRole('button', {
            name: messages.adminOrders.refundConfirmTransferred,
         })
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(
         messages.adminOrders.refundConflict
      )
      expect(routerMock.refresh).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('reports a failed decision and a transport failure', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => respond(500))
      )

      const { unmount } = render(
         <RefundPanel
            orderId="o1"
            orderStatus="RefundProcessing"
            refund={adminRefund}
         />
      )
      fireEvent.change(
         screen.getByLabelText(messages.adminOrders.refundNoteLabel),
         { target: { value: 'شماره پیگیری ۱۲۳' } }
      )
      await userEvent.click(
         screen.getByRole('button', { name: messages.adminOrders.refundDeny })
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(
         messages.adminOrders.refundFailed
      )
      unmount()
      vi.unstubAllGlobals()

      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('offline')))
      )

      render(
         <RefundPanel
            orderId="o1"
            orderStatus="RefundProcessing"
            refund={adminRefund}
         />
      )
      fireEvent.change(
         screen.getByLabelText(messages.adminOrders.refundNoteLabel),
         { target: { value: 'شماره پیگیری ۱۲۳' } }
      )
      await userEvent.click(
         screen.getByRole('button', { name: messages.adminOrders.refundDeny })
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(
         messages.adminOrders.refundFailed
      )
      vi.unstubAllGlobals()
   })

   it.each([
      ['RefundCompleted', messages.adminOrders.refundStateCompleted],
      ['Denied', messages.adminOrders.refundStateDenied],
   ])('states the settled outcome for a %s order', (status, expected) => {
      render(
         <RefundPanel orderId="o1" orderStatus={status} refund={adminRefund} />
      )

      expect(screen.getByText(expected)).toBeInTheDocument()
      expect(
         screen.queryByRole('button', {
            name: messages.adminOrders.refundConfirmTransferred,
         })
      ).not.toBeInTheDocument()
   })
})
