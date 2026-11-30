import { ProductReviews } from '@/app/(store)/(routes)/products/[productId]/components/reviews'
import messages from '@/message/fa.json'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { setCookie } from '../support/cookies'

/* A toast is a DOM-free side effect, so it is replaced by spies. */
const { toast } = await import('react-hot-toast')

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

/**
 * Storefront reviews.
 *
 * `GET/POST/DELETE /api/products/[productId]/reviews` were already complete —
 * including the verified-purchase rule and the duplicate guard — but nothing in
 * the UI called them. These tests pin every state the API can answer with, so a
 * customer who is not a buyer is told *why* rather than seeing a dead button.
 */

const review = {
   id: 'r1',
   rating: 4,
   text: 'کیفیت پارچه عالی بود.',
   createdAt: '2024-05-01T10:00:00.000Z',
   user: { name: 'سارا' },
}

function respond(status: number, body: unknown) {
   return Promise.resolve(
      Response.json(body, {
         status,
         headers: { 'Content-Type': 'application/json' },
      })
   )
}

/** The session flag `useAuthenticated` reads. */
function signIn() {
   setCookie('logged-in=true')
}

function signOut() {
   setCookie('logged-in=; expires=Thu, 01 Jan 1970 00:00:00 GMT')
}

function listBody(
   overrides: Partial<{ reviews: unknown[]; summary: unknown }> = {}
) {
   return {
      reviews: [review],
      summary: { count: 3, averageRating: 4.5 },
      ...overrides,
   }
}

beforeEach(() => {
   signOut()
})

describe('product reviews', () => {
   it('summarises the ratings and lists each review with its stars', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => respond(200, listBody()))
      )

      render(<ProductReviews productId="p1" />)

      expect(await screen.findByText('سارا')).toBeInTheDocument()
      expect(screen.getByText('کیفیت پارچه عالی بود.')).toBeInTheDocument()
      /* The average goes through `format.number` (Persian digits); the count is
         the interpolation value, so it stays Latin. */
      expect(screen.getByText('۴٫۵ از ۵ — از 3 نظر')).toBeInTheDocument()
      expect(
         screen.getByLabelText(
            messages.reviews.ratingAria.replace('{rating}', '4')
         )
      ).toBeInTheDocument()
      expect(
         screen.getByText(messages.reviews.verifiedBadge)
      ).toBeInTheDocument()
   })

   it('names an anonymous reviewer when the account has no name', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            respond(
               200,
               listBody({
                  reviews: [{ ...review, user: null }],
                  summary: { count: 1, averageRating: 4 },
               })
            )
         )
      )

      render(<ProductReviews productId="p1" />)

      expect(
         await screen.findByText(messages.reviews.anonymousReviewer)
      ).toBeInTheDocument()
   })

   it('tolerates a response without reviews or summary and reports no ratings yet', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => respond(200, {}))
      )

      render(<ProductReviews productId="p1" />)

      expect(
         await screen.findByText(messages.reviews.noRatingsYet)
      ).toBeInTheDocument()
      expect(screen.getByText(messages.reviews.empty)).toBeInTheDocument()
   })

   it('offers a retry when the list request fails', async () => {
      const fetchMock = vi
         .fn()
         .mockImplementationOnce(() => respond(500, {}))
         .mockImplementationOnce(() => respond(200, listBody()))
      vi.stubGlobal('fetch', fetchMock)

      render(<ProductReviews productId="p1" />)

      expect(
         await screen.findByText(messages.reviews.loadFailed)
      ).toBeInTheDocument()

      await userEvent.click(
         screen.getByRole('button', { name: messages.reviews.retry })
      )

      expect(await screen.findByText('سارا')).toBeInTheDocument()
      expect(fetchMock).toHaveBeenCalledTimes(2)
   })

   it('offers the same retry when the request throws', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('offline')))
      )

      render(<ProductReviews productId="p1" />)

      expect(
         await screen.findByText(messages.reviews.loadFailed)
      ).toBeInTheDocument()
   })

   it('asks a guest to sign in instead of showing the composer', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => respond(200, listBody()))
      )

      render(<ProductReviews productId="p1" />)

      expect(
         await screen.findByText(messages.reviews.loginToReview)
      ).toBeInTheDocument()
      expect(
         screen.queryByPlaceholderText(messages.reviews.textPlaceholder)
      ).not.toBeInTheDocument()
   })

   it('submits a rating and reloads the list', async () => {
      signIn()
      const fetchMock = vi
         .fn()
         .mockImplementationOnce(() => respond(200, listBody()))
         .mockImplementationOnce(() => respond(200, { ok: true }))
         .mockImplementationOnce(() =>
            respond(
               200,
               listBody({
                  summary: { count: 4, averageRating: 4.4 },
               })
            )
         )
      vi.stubGlobal('fetch', fetchMock)

      render(<ProductReviews productId="p1" />)
      await screen.findByText('سارا')

      /* A different star count has to reach the request body. */
      await userEvent.click(
         screen.getByRole('button', {
            name: messages.reviews.setRatingAria.replace('{rating}', '2'),
         })
      )
      fireEvent.change(screen.getByLabelText(messages.reviews.textLabel), {
         target: { value: '  ارسال سریع بود.  ' },
      })
      await userEvent.click(
         screen.getByRole('button', { name: messages.reviews.submit })
      )

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(messages.reviews.submitted)
      })
      const post = fetchMock.mock.calls[1]
      expect(post[1]).toMatchObject({ method: 'POST' })
      expect(JSON.parse(post[1].body)).toEqual({
         rating: 2,
         text: 'ارسال سریع بود.',
      })
      /* The composer resets after a successful submit. */
      expect(screen.getByLabelText(messages.reviews.textLabel)).toHaveValue('')
   })

   it('keeps the submit button disabled until the review is long enough', async () => {
      signIn()
      vi.stubGlobal(
         'fetch',
         vi.fn(() => respond(200, listBody()))
      )

      render(<ProductReviews productId="p1" />)
      await screen.findByText('سارا')

      const submit = screen.getByRole('button', {
         name: messages.reviews.submit,
      })
      expect(submit).toBeDisabled()

      fireEvent.change(screen.getByLabelText(messages.reviews.textLabel), {
         target: { value: 'ok' },
      })
      expect(submit).toBeDisabled()

      fireEvent.change(screen.getByLabelText(messages.reviews.textLabel), {
         target: { value: 'خوب' },
      })
      expect(submit).toBeEnabled()
   })

   it.each([
      [401, messages.reviews.errLoginRequired],
      [403, messages.reviews.errVerifiedPurchase],
      [409, messages.reviews.errAlreadyReviewed],
      [400, messages.reviews.errSubmitFailed],
   ])('explains a %i answer from the API', async (status, expected) => {
      signIn()
      const fetchMock = vi
         .fn()
         .mockImplementationOnce(() => respond(200, listBody()))
         .mockImplementationOnce(() => respond(status, {}))
      vi.stubGlobal('fetch', fetchMock)

      render(<ProductReviews productId="p1" />)
      await screen.findByText('سارا')

      fireEvent.change(screen.getByLabelText(messages.reviews.textLabel), {
         target: { value: 'نظر آزمایشی' },
      })
      await userEvent.click(
         screen.getByRole('button', { name: messages.reviews.submit })
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(expected)
   })

   it('reports a transport failure while submitting', async () => {
      signIn()
      const fetchMock = vi
         .fn()
         .mockImplementationOnce(() => respond(200, listBody()))
         .mockImplementationOnce(() => Promise.reject(new Error('offline')))
      vi.stubGlobal('fetch', fetchMock)

      render(<ProductReviews productId="p1" />)
      await screen.findByText('سارا')

      fireEvent.change(screen.getByLabelText(messages.reviews.textLabel), {
         target: { value: 'نظر آزمایشی' },
      })
      await userEvent.click(
         screen.getByRole('button', { name: messages.reviews.submit })
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(
         messages.reviews.errSubmitFailed
      )
   })

   it('deletes the customer review after a successful confirmation', async () => {
      signIn()
      const fetchMock = vi
         .fn()
         .mockImplementationOnce(() => respond(200, listBody()))
         .mockImplementationOnce(() => respond(200, { ok: true }))
         .mockImplementationOnce(() =>
            respond(200, {
               reviews: [],
               summary: { count: 0, averageRating: 0 },
            })
         )
      vi.stubGlobal('fetch', fetchMock)

      render(<ProductReviews productId="p1" />)
      await screen.findByText('سارا')

      await userEvent.click(
         screen.getByRole('button', { name: messages.reviews.deleteMine })
      )

      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(messages.reviews.deleted)
      })
      expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'DELETE' })
      expect(
         await screen.findByText(messages.reviews.empty)
      ).toBeInTheDocument()
   })

   it('reports a refused deletion', async () => {
      signIn()
      const fetchMock = vi
         .fn()
         .mockImplementationOnce(() => respond(200, listBody()))
         .mockImplementationOnce(() => respond(500, {}))
      vi.stubGlobal('fetch', fetchMock)

      render(<ProductReviews productId="p1" />)
      await screen.findByText('سارا')

      await userEvent.click(
         screen.getByRole('button', { name: messages.reviews.deleteMine })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            messages.reviews.errDeleteFailed
         )
      })
   })

   it('reports a transport failure while deleting', async () => {
      signIn()
      const fetchMock = vi
         .fn()
         .mockImplementationOnce(() => respond(200, listBody()))
         .mockImplementationOnce(() => Promise.reject(new Error('offline')))
      vi.stubGlobal('fetch', fetchMock)

      render(<ProductReviews productId="p1" />)
      await screen.findByText('سارا')

      await userEvent.click(
         screen.getByRole('button', { name: messages.reviews.deleteMine })
      )

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            messages.reviews.errDeleteFailed
         )
      })
   })
})
