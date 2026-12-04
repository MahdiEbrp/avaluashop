import { CodeForm } from '@/app/admin/(dashboard)/codes/components/code-form'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { routerMock } from '../support/navigation'

vi.mock('next/navigation', async (importOriginal) => {
   const actual = await importOriginal<typeof import('next/navigation')>()
   const navigation = await import('../support/navigation')

   return { ...actual, ...navigation, useRouter: () => routerMock }
})

vi.mock('react-hot-toast', () => ({
   toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))

/* Radix locks body pointer-events while a popover is open, which jsdom cannot
   recompute; the pointer-events check is disabled for these interactions. */
const user = () => userEvent.setup({ pointerEventsCheck: 0 })

const jsonResponse = (body: unknown, status = 200) =>
   Response.json(body, {
      status,
      headers: { 'Content-Type': 'application/json' },
   })

const fetchMock = () =>
   vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(jsonResponse({ id: 'code-1' }, 200))
   )

/** Opens the popover and applies «روز ۱۰ تا ۱۵» of the visible month. */
async function applyValidity() {
   await user().click(screen.getByRole('button', { name: 'بازه اعتبار' }))
   await user().click(await screen.findByRole('button', { name: '۱۰' }))
   await user().click(screen.getByRole('button', { name: '۱۵' }))
   await user().click(screen.getByRole('button', { name: 'اعمال' }))
}

beforeEach(() => {
   routerMock.push.mockClear()
   routerMock.refresh.mockClear()
})

describe('CodeForm', () => {
   it('gates the submit button on the validity range and uppercases the code', async () => {
      vi.stubGlobal('fetch', fetchMock())
      render(<CodeForm />)

      const submit = screen.getByRole('button', { name: /ثبت کد تخفیف/ })

      expect(submit).toBeDisabled()

      await user().type(
         screen.getByRole('textbox', { name: /کد تخفیف/ }),
         'winter20'
      )

      expect(screen.getByRole('textbox', { name: /کد تخفیف/ })).toHaveValue(
         'WINTER20'
      )

      await applyValidity()

      expect(submit).toBeEnabled()
      vi.unstubAllGlobals()
   })

   it('submits the Tehran-bounded ISO payload and returns to the list', async () => {
      const mock = fetchMock()

      vi.stubGlobal('fetch', mock)
      const { toast } = await import('react-hot-toast')

      render(<CodeForm />)

      await user().type(
         screen.getByRole('textbox', { name: /کد تخفیف/ }),
         'winter20'
      )
      await user().clear(screen.getByLabelText('درصد تخفیف'))
      await user().type(screen.getByLabelText('درصد تخفیف'), '25')
      await user().type(
         screen.getByRole('textbox', { name: /توضیحات/ }),
         'کمپین زمستانه'
      )
      await applyValidity()
      await user().click(screen.getByRole('button', { name: /ثبت کد تخفیف/ }))

      await waitFor(() => {
         expect(mock).toHaveBeenCalledTimes(1)
      })

      const [url, init] = mock.mock.calls[0] as [string, RequestInit]
      const body = JSON.parse(init.body as string) as Record<string, unknown>

      expect(url).toBe('/api/admin/codes')
      expect(init?.method).toBe('POST')
      expect(body.code).toBe('WINTER20')
      expect(body.percent).toBe(25)
      expect(body.description).toBe('کمپین زمستانه')
      expect(body.stock).toBe(10)
      expect(body.maxDiscountAmount).toBe(500_000)
      expect(body.minOrderAmount).toBe(0)
      expect(body.maxUsesPerUser).toBe(1)
      expect(String(body.startDate)).toMatch(
         /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
      )
      expect(String(body.endDate)).toMatch(
         /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
      )
      expect(new Date(String(body.endDate)).getTime()).toBeGreaterThan(
         new Date(String(body.startDate)).getTime()
      )
      await waitFor(() => {
         expect(toast.success).toHaveBeenCalledWith(
            'کد تخفیف با موفقیت ثبت شد.'
         )
      })
      expect(routerMock.push).toHaveBeenCalledWith('/admin/codes')
      expect(routerMock.refresh).toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('maps the duplicate-code error from the API', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               jsonResponse({ message: 'DISCOUNT_CODE_ALREADY_EXISTS' }, 409)
            )
         )
      )
      const { toast } = await import('react-hot-toast')

      render(<CodeForm />)
      await user().type(screen.getByRole('textbox', { name: /کد تخفیف/ }), 'WINTER20')
      await applyValidity()
      await user().click(screen.getByRole('button', { name: /ثبت کد تخفیف/ }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'این کد تخفیف قبلاً ثبت شده است.'
         )
      })
      expect(routerMock.push).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
   })

   it('maps the invalid-payload error from the API', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               jsonResponse({ message: 'INVALID_DISCOUNT_CODE' }, 422)
            )
         )
      )
      const { toast } = await import('react-hot-toast')

      render(<CodeForm />)
      await user().type(screen.getByRole('textbox', { name: /کد تخفیف/ }), 'WINTER20')
      await applyValidity()
      await user().click(screen.getByRole('button', { name: /ثبت کد تخفیف/ }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith(
            'اطلاعات کد تخفیف معتبر نیست.'
         )
      })
      vi.unstubAllGlobals()
   })

   it('falls back to the generic message on an unknown API error', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.resolve(jsonResponse({ message: 'WEIRD' }, 500)))
      )
      const { toast } = await import('react-hot-toast')

      render(<CodeForm />)
      await user().type(screen.getByRole('textbox', { name: /کد تخفیف/ }), 'WINTER20')
      await applyValidity()
      await user().click(screen.getByRole('button', { name: /ثبت کد تخفیف/ }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ثبت کد تخفیف انجام نشد.')
      })
      vi.unstubAllGlobals()
   })

   it('falls back to the generic message when the error body is not JSON', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               new Response('not-json', {
                  status: 500,
                  headers: { 'Content-Type': 'text/plain' },
               })
            )
         )
      )
      const { toast } = await import('react-hot-toast')

      render(<CodeForm />)
      await user().type(screen.getByRole('textbox', { name: /کد تخفیف/ }), 'WINTER20')
      await applyValidity()
      await user().click(screen.getByRole('button', { name: /ثبت کد تخفیف/ }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ثبت کد تخفیف انجام نشد.')
      })
      vi.unstubAllGlobals()
   })

   it('reports a network failure', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('network down')))
      )
      const { toast } = await import('react-hot-toast')

      render(<CodeForm />)
      await user().type(screen.getByRole('textbox', { name: /کد تخفیف/ }), 'WINTER20')
      await applyValidity()
      await user().click(screen.getByRole('button', { name: /ثبت کد تخفیف/ }))

      await waitFor(() => {
         expect(toast.error).toHaveBeenCalledWith('ثبت کد تخفیف ناموفق بود.')
      })
      vi.unstubAllGlobals()
   })

   it('does nothing when the form is submitted before a range is picked', async () => {
      const mock = fetchMock()

      vi.stubGlobal('fetch', mock)
      const { container } = render(<CodeForm />)
      const form = container.querySelector('form')

      if (!form) throw new Error('the code form is not rendered')

      const { fireEvent } = await import('@testing-library/react')

      fireEvent.submit(form)

      expect(mock).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
   })
})
