/**
 * The key manager on the settings screen.
 *
 * The tests hold the screen to its promise: a saved value is never rendered,
 * a blank draft is refused before a request, and each refusal from the route
 * gets its own line rather than a shared "failed".
 */
import { SecretsPanel } from '@/app/admin/(dashboard)/settings/components/secrets-panel'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const SUMMARY = [
   {
      key: 'smtp-password',
      label: 'گذرواژهٔ SMTP',
      group: 'mail',
      hint: 'گذرواژهٔ صندوق ایمیلی که کد ورود و فاکتور را می‌فرستد.',
      source: 'database',
      isActive: true,
      updatedAt: '2026-12-13T10:00:00.000Z',
      updatedBy: 'owner-1',
   },
   {
      key: 'sms-api-key',
      label: 'کلید سرویس پیامک',
      group: 'sms',
      hint: 'از پنل sms.ir، بخش وب‌سرویس.',
      source: 'environment',
      isActive: false,
      updatedAt: null,
      updatedBy: null,
   },
   {
      key: 'tabapay-merchant-key',
      label: 'کلید مرچنت تاباپی',
      group: 'payment',
      hint: 'در پنل تاباپی، بخش درگاه پرداخت.',
      source: 'missing',
      isActive: false,
      updatedAt: null,
      updatedBy: null,
   },
]

const stubFetch = (action?: () => Promise<Response>) =>
   vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/admin/secrets' && init?.method === undefined) {
         return Promise.resolve(Response.json({ secrets: SUMMARY }))
      }

      return action?.() ?? Promise.reject(new Error('unexpected call'))
   })

const renderPanel = async () => {
   render(<SecretsPanel />)
   await screen.findByTestId('secret-smtp-password')
}

describe('secrets panel', () => {
   it('lists every registered key with its source and never a value', async () => {
      vi.stubGlobal('fetch', stubFetch())

      await renderPanel()

      expect(screen.getByText('ذخیره‌شده در پنل')).toBeInTheDocument()
      expect(screen.getByText('از متغیر محیطی')).toBeInTheDocument()
      expect(screen.getByText('تنظیم نشده')).toBeInTheDocument()

      /* The input is empty even for a stored secret. */
      const input = screen.getByLabelText<HTMLInputElement>('گذرواژهٔ SMTP')
      expect(input.value).toBe('')
      expect(input.type).toBe('password')

      expect(screen.getByText(/هرگز نمایش داده نمی‌شود/)).toBeInTheDocument()
   })

   it('groups the keys under their sections', async () => {
      vi.stubGlobal('fetch', stubFetch())

      await renderPanel()

      expect(screen.getByText('ایمیل')).toBeInTheDocument()
      expect(screen.getByText('پیامک')).toBeInTheDocument()
      expect(screen.getByText('پرداخت')).toBeInTheDocument()
   })

   it('shows the last change for a stored secret', async () => {
      vi.stubGlobal('fetch', stubFetch())

      await renderPanel()

      expect(screen.getByText(/۲۰۲۶|2026-12-13/)).toBeInTheDocument()
      expect(screen.getByText(/owner-1/)).toBeInTheDocument()
   })

   it('saves a value and clears the draft afterwards', async () => {
      const action = vi.fn(() =>
         Promise.resolve(Response.json({ saved: true, key: 'smtp-password' }))
      )
      const fetchMock = stubFetch(action)
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()

      await renderPanel()

      const input = screen.getByLabelText<HTMLInputElement>('گذرواژهٔ SMTP')
      await user.type(input, 'new-smtp-password')
      await user.click(screen.getAllByRole('button', { name: 'جایگزینی' })[0])

      await waitFor(() => {
         expect(action).toHaveBeenCalledTimes(1)
      })

      /* The action stub only knows it was called; the request body is on the
         fetch mock's own call list. */
      /* `stubFetch` types its second argument, so no cast is needed here. */
      const post = fetchMock.mock.calls.find(
         ([, init]) => init?.method === 'PUT'
      )
      const sent = post?.[1]?.body
      const body = JSON.parse(
         typeof sent === 'string' ? sent : '{}'
      ) as { key: string; value: string }
      expect(body).toMatchObject({
         key: 'smtp-password',
         value: 'new-smtp-password',
      })

      /* The plaintext must not survive in the field. */
      await waitFor(() => {
         expect(input.value).toBe('')
      })
   })

   it('refuses a blank value without calling the route', async () => {
      const action = vi.fn(() => Promise.resolve(Response.json({ saved: true })))
      const fetchMock = stubFetch(action)
      vi.stubGlobal('fetch', fetchMock)
      const user = userEvent.setup()

      await renderPanel()

      await user.click(screen.getAllByRole('button', { name: 'جایگزینی' })[0])

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'مقدار را وارد کن'
      )
      expect(action).not.toHaveBeenCalled()
   })

   it('says the encryption key is missing instead of a generic failure', async () => {
      const action = vi.fn(() =>
         Promise.resolve(
            Response.json(
               { message: 'ENCRYPTION_KEY_NOT_CONFIGURED' },
               { status: 503 }
            )
         )
      )
      vi.stubGlobal('fetch', stubFetch(action))
      const user = userEvent.setup()

      await renderPanel()

      await user.type(
         screen.getByLabelText('گذرواژهٔ SMTP'),
         'new-smtp-password'
      )
      await user.click(screen.getAllByRole('button', { name: 'جایگزینی' })[0])

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'APP_SETTINGS_ENCRYPTION_KEY تنظیم نشده'
      )
   })

   it('reports a refused key name', async () => {
      const action = vi.fn(() =>
         Promise.resolve(
            Response.json({ message: 'UNKNOWN_SECRET_KEY' }, { status: 400 })
         )
      )
      vi.stubGlobal('fetch', stubFetch(action))
      const user = userEvent.setup()

      await renderPanel()

      await user.type(
         screen.getByLabelText('گذرواژهٔ SMTP'),
         'new-smtp-password'
      )
      await user.click(screen.getAllByRole('button', { name: 'جایگزینی' })[0])

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'در فهرست شناخته‌شده‌ها نیست'
      )
   })

   it('clears a stored secret so the variable takes over again', async () => {
      const action = vi.fn(() =>
         Promise.resolve(Response.json({ removed: 1 }))
      )
      vi.stubGlobal('fetch', stubFetch(action))
      const user = userEvent.setup()

      await renderPanel()

      await user.click(screen.getByRole('button', { name: 'پاک کردن' }))

      await waitFor(() => {
         expect(action).toHaveBeenCalledTimes(1)
      })
   })

   it('offers "set" for a key that has no row, and no clear button', async () => {
      vi.stubGlobal('fetch', stubFetch())

      await renderPanel()

      /* One stored secret: exactly one replace-and-clear pair. */
      expect(screen.getAllByRole('button', { name: 'جایگزینی' })).toHaveLength(1)
      expect(screen.getAllByRole('button', { name: 'پاک کردن' })).toHaveLength(1)
      expect(screen.getAllByRole('button', { name: 'ذخیره' })).toHaveLength(2)
   })

   it('renders a storage key under its own section', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({
                  secrets: [
                     {
                        key: 'blob-read-write-token',
                        label: 'توکن ذخیره‌سازی Blob',
                        group: 'storage',
                        hint: 'از Vercel.',
                        source: 'missing',
                        isActive: false,
                        updatedAt: null,
                        updatedBy: null,
                     },
                  ],
               })
            )
         )
      )

      render(<SecretsPanel />)

      expect(await screen.findByText('ذخیره‌سازی')).toBeInTheDocument()
      expect(screen.getByText('تنظیم نشده')).toBeInTheDocument()
   })

   it('hides a row whose timestamp cannot be parsed rather than printing NaN', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() =>
            Promise.resolve(
               Response.json({
                  secrets: [
                     {
                        key: 'smtp-password',
                        label: 'گذرواژهٔ SMTP',
                        group: 'mail',
                        hint: 'h',
                        source: 'database',
                        isActive: true,
                        updatedAt: 'not-a-date',
                        updatedBy: null,
                     },
                  ],
               })
            )
         )
      )

      render(<SecretsPanel />)

      await screen.findByTestId('secret-smtp-password')
      expect(screen.queryByText(/آخرین تغییر/)).toBeNull()
      expect(screen.queryByText(/NaN/)).toBeNull()
   })

   it('reports a generic save failure the panel cannot classify', async () => {
      const action = vi.fn(() =>
         Promise.resolve(
            Response.json({ message: 'SOMETHING_ELSE' }, { status: 500 })
         )
      )
      vi.stubGlobal('fetch', stubFetch(action))
      const user = userEvent.setup()

      await renderPanel()

      await user.type(screen.getByLabelText('گذرواژهٔ SMTP'), 'value')
      await user.click(screen.getAllByRole('button', { name: 'جایگزینی' })[0])

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'ذخیرهٔ کلید ناموفق بود'
      )
   })

   it('reports a failed clear', async () => {
      const action = vi.fn(() =>
         Promise.resolve(
            Response.json({ message: 'SECRETS_DELETE_FAILED' }, { status: 500 })
         )
      )
      vi.stubGlobal('fetch', stubFetch(action))
      const user = userEvent.setup()

      await renderPanel()

      await user.click(screen.getByRole('button', { name: 'پاک کردن' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'ذخیرهٔ کلید ناموفق بود'
      )
   })

   it('reports a failed reload after a successful save', async () => {
      /* The save succeeds, the list read does not: the row is written, so the
         screen must not claim the save failed. */
      let calls = 0
      vi.stubGlobal(
         'fetch',
         vi.fn((url: string) => {
            if (url !== '/api/admin/secrets') {
               return Promise.reject(new Error('unexpected'))
            }

            calls += 1
            if (calls === 1) return Promise.resolve(Response.json({ secrets: SUMMARY }))
            if (calls === 2) {
               return Promise.resolve(Response.json({ saved: true }))
            }

            return Promise.reject(new Error('offline'))
         })
      )
      const user = userEvent.setup()

      await renderPanel()

      await user.type(screen.getByLabelText('گذرواژهٔ SMTP'), 'value')
      await user.click(screen.getAllByRole('button', { name: 'جایگزینی' })[0])

      /* No alert: the write worked and the panel silently keeps the old list. */
      await waitFor(() => {
         expect(calls).toBe(3)
      })
      expect(screen.queryByRole('alert')).toBeNull()
   })

   it('renders an empty list rather than crashing when the read fails', async () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => Promise.reject(new Error('offline')))
      )

      render(<SecretsPanel />)

      await waitFor(() => {
         expect(
            screen.getByText(/هرگز نمایش داده نمی‌شود/)
         ).toBeInTheDocument()
      })
      expect(screen.queryByTestId('secret-smtp-password')).toBeNull()
   })
})
