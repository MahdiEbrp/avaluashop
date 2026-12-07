import SettingsPage from '@/app/admin/(dashboard)/settings/page'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { fetchBody, withFetch } from '../support/http'

const loaded = {
   currency: 'IRT',
   activeTaxRates: 2,
   activeGateways: 1,
   gatewayCount: 3,
}

afterEach(() => {
   vi.unstubAllGlobals()
})

describe('admin settings page', () => {
   it('shows the loading state before the settings arrive', () => {
      vi.stubGlobal(
         'fetch',
         vi.fn(() => new Promise<never>(() => {
            /* never settles: keeps the in-flight state observable */
         }))
      )

      render(<SettingsPage />)

      expect(screen.getByText('در حال بارگذاری...')).toBeInTheDocument()
   })

   it('renders the store identity and the two split-screen links', async () => {
      withFetch([{ json: loaded }])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByText('تنظیمات فروشگاه')).toBeInTheDocument()
      })

      /* Tax and the gateway moved to their own screens; this page is now a
         directory with a live count, not a second editor for either. */
      expect(screen.getByRole('link', { name: /مالیات/ })).toHaveAttribute(
         'href',
         '/admin/tax'
      )
      expect(
         screen.getByRole('link', { name: /درگاه‌های پرداخت/ })
      ).toHaveAttribute('href', '/admin/gateways')
      expect(screen.getByText('2 نرخ فعال')).toBeInTheDocument()
      expect(screen.getByText('1 فعال از 3 درگاه')).toBeInTheDocument()
   })

   it('no longer offers a tax or gateway editor', async () => {
      withFetch([{ json: loaded }])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByText('تنظیمات فروشگاه')).toBeInTheDocument()
      })

      /* One field in one place: a second editor for `taxRate` was how the two
         drifted apart in the first place. */
      expect(screen.queryByLabelText(/کلید مرچنت/)).not.toBeInTheDocument()
      expect(screen.queryByLabelText(/نرخ مالیات/)).not.toBeInTheDocument()
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
   })

   it('shows the currency as a read-only field', async () => {
      withFetch([{ json: loaded }])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByText('تنظیمات فروشگاه')).toBeInTheDocument()
      })

      const currency = screen.getByDisplayValue('تومان (IRT)')
      expect(currency).toBeDisabled()
   })

   it('saves the currency and reports success', async () => {
      const user = userEvent.setup()
      const fetchMock = withFetch([
         { json: loaded },
         { json: { saved: true } },
      ])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByText('تنظیمات فروشگاه')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'ذخیره تنظیمات' }))

      await waitFor(() => {
         expect(screen.getByRole('status')).toHaveTextContent(
            'تنظیمات ذخیره شد.'
         )
      })
      expect(fetchBody(fetchMock, 1)).toEqual({ currency: 'IRT' })
   })

   it('maps a save failure code to its Persian sentence', async () => {
      const user = userEvent.setup()
      withFetch([
         { json: loaded },
         { json: { message: 'SETTINGS_SAVE_FAILED' }, status: 500 },
      ])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByText('تنظیمات فروشگاه')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'ذخیره تنظیمات' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'ذخیره تنظیمات ناموفق بود.'
         )
      })
   })

   it('falls back to the generic sentence for an unknown code', async () => {
      const user = userEvent.setup()
      withFetch([
         { json: loaded },
         { json: { message: 'SOMETHING_NEW' }, status: 500 },
      ])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByText('تنظیمات فروشگاه')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'ذخیره تنظیمات' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'ذخیره تنظیمات ناموفق بود.'
         )
      })
   })

   it('reports a read failure and offers a retry', async () => {
      withFetch([{ reject: new Error('boom') }])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت تنظیمات انجام نشد.'
         )
      })
      expect(screen.getByRole('button', { name: 'تلاش دوباره' })).toBeEnabled()
   })

   it('retries the read when the retry button is pressed', async () => {
      const user = userEvent.setup()
      withFetch([{ reject: new Error('boom') }, { json: loaded }])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByRole('button', { name: 'تلاش دوباره' })).toBeVisible()
      })

      await user.click(screen.getByRole('button', { name: 'تلاش دوباره' }))

      await waitFor(() => {
         expect(screen.getByText('تنظیمات فروشگاه')).toBeInTheDocument()
      })
   })

   it('falls back when the read rejection is not an Error', async () => {
      withFetch([{ reject: 'boom' }])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت تنظیمات انجام نشد.'
         )
      })
   })

   it('falls back to the generic sentence when the save body is empty', async () => {
      const user = userEvent.setup()
      withFetch([{ json: loaded }, { json: {}, status: 500 }])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByText('تنظیمات فروشگاه')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'ذخیره تنظیمات' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'ذخیره تنظیمات ناموفق بود.'
         )
      })
   })

   it('falls back when the save rejection is not an Error', async () => {
      const user = userEvent.setup()
      withFetch([{ json: loaded }, { reject: 'boom' }])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByText('تنظیمات فروشگاه')).toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'ذخیره تنظیمات' }))

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'ذخیره تنظیمات ناموفق بود.'
         )
      })
   })

   it('shows the raw code when the error carries no body', async () => {
      withFetch([{ json: {}, status: 500 }])

      render(<SettingsPage />)

      await waitFor(() => {
         expect(screen.getByRole('alert')).toHaveTextContent(
            'دریافت تنظیمات انجام نشد.'
         )
      })
   })
})
