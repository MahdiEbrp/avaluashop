import { InstallWizard } from '@/app/install/components/install-wizard'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { present } from '../support/assert'
import { fetchBody, withFetch } from '../support/http'
import { stubLocation } from '../support/location'

const user = userEvent.setup()

afterEach(() => {
   vi.unstubAllGlobals()
   vi.unstubAllEnvs()
})

function defaults(
   overrides: Partial<Parameters<typeof InstallWizard>[0]> = {}
) {
   return {
      unavailable: null,
      version: '1.0.0',
      mailPasswordStored: false,
      ...overrides,
   }
}

function renderWizard(
   overrides: Partial<Parameters<typeof InstallWizard>[0]> = {}
) {
   render(<InstallWizard {...defaults(overrides)} />)
}

/** Fill the mail step and advance once a successful test has been accepted. */
async function reachAdminStep({
   allowTest = true,
   user: address = 'mailer@shop.ir',
} = {}) {
   await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

   fireEvent.change(screen.getByLabelText('میزبان SMTP'), {
      target: { value: 'smtp.shop.ir' },
   })
   fireEvent.change(screen.getByLabelText('نام کاربری ایمیل'), {
      target: { value: address },
   })
   fireEvent.change(screen.getByLabelText('گذرواژه ایمیل'), {
      target: { value: 'smtp-secret' },
   })
   fireEvent.change(screen.getByLabelText('نشانی دریافت آزمایشی'), {
      target: { value: 'owner@shop.ir' },
   })

   if (!allowTest) return

   withFetch([{ json: { delivered: true, message: 'MAIL_SENT' } }])
   await user.click(screen.getByRole('button', { name: 'ارسال ایمیل آزمایشی' }))
   await screen.findByRole('status')
   await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))
}

function fillAdmin() {
   fireEvent.change(screen.getByLabelText('نام و نام خانوادگی'), {
      target: { value: 'Sara Ahmadi' },
   })
   fireEvent.change(screen.getByLabelText('ایمیل'), {
      target: { value: 'owner@shop.ir' },
   })
   fireEvent.change(screen.getByLabelText('گذرواژه'), {
      target: { value: 'a long enough password' },
   })
   fireEvent.change(screen.getByLabelText('تکرار گذرواژه'), {
      target: { value: 'a long enough password' },
   })
}

describe('install wizard — system step', () => {
   it('reports the database as ready and only then offers the next step', () => {
      renderWizard()

      expect(
         screen.getByRole('heading', { name: 'راه‌اندازی آوالونا شاپ' })
      ).toBeInTheDocument()
      expect(screen.getByText(/پایگاه داده در دسترس است/)).toBeInTheDocument()
      expect(
         screen.getByRole('button', { name: 'مرحله بعد' })
      ).toBeInTheDocument()
   })

   it('shows a diagnostic and no form when the database is unreachable', () => {
      renderWizard({ unavailable: 'database_unreachable' })

      expect(
         screen.getByRole('heading', { name: 'نصب امکان‌پذیر نیست' })
      ).toBeInTheDocument()
      expect(
         screen.getByText(/ارتباط با پایگاه داده برقرار نشد/)
      ).toBeInTheDocument()
      /* Nothing to type: there is no safe account to create yet. */
      expect(screen.queryByLabelText('گذرواژه')).not.toBeInTheDocument()
      expect(
         screen.queryByRole('button', { name: 'مرحله بعد' })
      ).not.toBeInTheDocument()
   })

   it('names the missing schema as the reason when tables are absent', () => {
      renderWizard({ unavailable: 'schema_not_applied' })

      expect(screen.getByText(/جدول‌های برنامه ساخته نشده/)).toBeInTheDocument()
   })
})

describe('install wizard — mail step', () => {
   it('unlocks the next step only after a successful test delivery', async () => {
      renderWizard()
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      const next = screen.getByRole('button', { name: 'مرحله بعد' })
      expect(next).toBeDisabled()

      fireEvent.change(screen.getByLabelText('میزبان SMTP'), {
         target: { value: 'smtp.shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('نام کاربری ایمیل'), {
         target: { value: 'mailer@shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('گذرواژه ایمیل'), {
         target: { value: 'smtp-secret' },
      })
      fireEvent.change(screen.getByLabelText('نشانی دریافت آزمایشی'), {
         target: { value: 'owner@shop.ir' },
      })

      const fetchMock = withFetch([
         {
            json: { delivered: false, message: 'SMTP_AUTH_FAILED' },
            status: 502,
         },
      ])
      await user.click(
         screen.getByRole('button', { name: 'ارسال ایمیل آزمایشی' })
      )

      /* A failed delivery keeps the gate shut and names the real reason. */
      expect(await screen.findByRole('alert')).toHaveTextContent(
         'نام کاربری یا گذرواژه ایمیل پذیرفته نشد.'
      )
      expect(screen.getByRole('button', { name: 'مرحله بعد' })).toBeDisabled()
      expect(fetchMock).toHaveBeenCalledWith(
         '/api/install/test-email',
         expect.objectContaining({ method: 'POST' })
      )
      expect(fetchBody(fetchMock)).toMatchObject({
         to: 'owner@shop.ir',
         mail: {
            host: 'smtp.shop.ir',
            user: 'mailer@shop.ir',
            password: 'smtp-secret',
            secure: true,
         },
      })
   })

   it('re-arms the gate when the account changes after a successful test', async () => {
      renderWizard()
      await reachAdminStep()

      /* The proof survives a step change: the account is the same one. */
      await user.click(screen.getByRole('button', { name: 'مرحله قبل' }))
      expect(screen.getByRole('status')).toBeInTheDocument()

      fireEvent.change(screen.getByLabelText('میزبان SMTP'), {
         target: { value: 'smtp.other.ir' },
      })

      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'مرحله بعد' })).toBeDisabled()
   })

   it('reports a rate-limited test as "wait", not as a credential error', async () => {
      renderWizard()
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      fireEvent.change(screen.getByLabelText('میزبان SMTP'), {
         target: { value: 'smtp.shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('نام کاربری ایمیل'), {
         target: { value: 'mailer@shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('گذرواژه ایمیل'), {
         target: { value: 'smtp-secret' },
      })
      fireEvent.change(screen.getByLabelText('نشانی دریافت آزمایشی'), {
         target: { value: 'owner@shop.ir' },
      })

      withFetch([{ json: {}, status: 429 }])
      await user.click(
         screen.getByRole('button', { name: 'ارسال ایمیل آزمایشی' })
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'تعداد تلاش‌ها بیش از حد مجاز است.'
      )
   })

   it('reports a network failure while testing', async () => {
      renderWizard()
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      fireEvent.change(screen.getByLabelText('میزبان SMTP'), {
         target: { value: 'smtp.shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('نام کاربری ایمیل'), {
         target: { value: 'mailer@shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('گذرواژه ایمیل'), {
         target: { value: 'smtp-secret' },
      })
      fireEvent.change(screen.getByLabelText('نشانی دریافت آزمایشی'), {
         target: { value: 'owner@shop.ir' },
      })

      withFetch([{ reject: new Error('offline') }])
      await user.click(
         screen.getByRole('button', { name: 'ارسال ایمیل آزمایشی' })
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'آزمایش ایمیل انجام نشد.'
      )
   })

   it('submits a service account, an explicit port and a relaxed TLS flag', async () => {
      renderWizard()
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      fireEvent.change(
         screen.getByLabelText('سرویس ایمیل (اختیاری، مانند Gmail)'),
         {
            target: { value: 'Gmail' },
         }
      )
      fireEvent.change(screen.getByLabelText('درگاه'), {
         target: { value: '465' },
      })
      fireEvent.click(screen.getByLabelText('اتصال امن (TLS)'))
      fireEvent.change(screen.getByLabelText('نام کاربری ایمیل'), {
         target: { value: 'mailer@shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('گذرواژه ایمیل'), {
         target: { value: 'smtp-secret' },
      })
      fireEvent.change(screen.getByLabelText('نشانی دریافت آزمایشی'), {
         target: { value: 'owner@shop.ir' },
      })

      const fetchMock = withFetch([
         { json: { delivered: true, message: 'MAIL_SENT' } },
      ])
      await user.click(
         screen.getByRole('button', { name: 'ارسال ایمیل آزمایشی' })
      )
      await screen.findByRole('status')

      expect(fetchBody(fetchMock)).toMatchObject({
         mail: {
            service: 'Gmail',
            port: 465,
            secure: false,
            user: 'mailer@shop.ir',
         },
      })
      expect(fetchBody(fetchMock).mail).not.toHaveProperty('host')
   })

   it('returns to the system step from the mail step', async () => {
      renderWizard()
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))
      await user.click(screen.getByRole('button', { name: 'مرحله قبل' }))

      expect(screen.getByText(/پایگاه داده در دسترس است/)).toBeInTheDocument()
   })

   it('tells the operator a sealed password is already stored', async () => {
      renderWizard({ mailPasswordStored: true })
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      expect(
         screen.getByText(/گذرواژه روی سرور ذخیره شده است/)
      ).toBeInTheDocument()
   })

   it('keeps the send button disabled until the recipient parses', async () => {
      renderWizard()
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      const send = screen.getByRole('button', { name: 'ارسال ایمیل آزمایشی' })
      expect(send).toBeDisabled()

      fireEvent.change(screen.getByLabelText('نشانی دریافت آزمایشی'), {
         target: { value: 'not-an-address' },
      })
      expect(send).toBeDisabled()

      fireEvent.change(screen.getByLabelText('نشانی دریافت آزمایشی'), {
         target: { value: 'owner@shop.ir' },
      })
      expect(send).toBeEnabled()
   })
})

describe('install wizard — admin step', () => {
   it('requires a name, a valid address and a confirmed 12-character password', async () => {
      renderWizard()
      await reachAdminStep()

      const next = screen.getByRole('button', { name: 'مرحله بعد' })
      expect(next).toBeDisabled()

      fireEvent.change(screen.getByLabelText('نام و نام خانوادگی'), {
         target: { value: 'S' },
      })
      expect(next).toBeDisabled()

      fireEvent.change(screen.getByLabelText('نام و نام خانوادگی'), {
         target: { value: 'Sara Ahmadi' },
      })
      fireEvent.change(screen.getByLabelText('ایمیل'), {
         target: { value: 'not-an-address' },
      })
      expect(next).toBeDisabled()

      fireEvent.change(screen.getByLabelText('ایمیل'), {
         target: { value: 'owner@shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('گذرواژه'), {
         target: { value: 'short' },
      })
      fireEvent.change(screen.getByLabelText('تکرار گذرواژه'), {
         target: { value: 'short' },
      })
      expect(next).toBeDisabled()

      fireEvent.change(screen.getByLabelText('گذرواژه'), {
         target: { value: 'a long enough password' },
      })
      fireEvent.change(screen.getByLabelText('تکرار گذرواژه'), {
         target: { value: 'a long enough password' },
      })
      expect(next).toBeEnabled()
   })

   it('refuses a password longer than the upper bound', async () => {
      renderWizard()
      await reachAdminStep()
      fillAdmin()

      const tooLong = 'a'.repeat(129)
      fireEvent.change(screen.getByLabelText('گذرواژه'), {
         target: { value: tooLong },
      })
      fireEvent.change(screen.getByLabelText('تکرار گذرواژه'), {
         target: { value: tooLong },
      })

      expect(screen.getByRole('button', { name: 'مرحله بعد' })).toBeDisabled()
   })

   it('can go back to the mail step', async () => {
      renderWizard()
      await reachAdminStep()

      await user.click(screen.getByRole('button', { name: 'مرحله قبل' }))

      expect(screen.getByLabelText('میزبان SMTP')).toBeInTheDocument()
   })

   it('carries the optional phone number into the summary', async () => {
      renderWizard()
      await reachAdminStep()
      fillAdmin()
      fireEvent.change(screen.getByLabelText('شماره همراه (اختیاری)'), {
         target: { value: '09123456789' },
      })
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      const fetchMock = withFetch([
         { status: 201, json: { status: 'success' } },
      ])
      stubLocation({ origin: 'http://localhost', assign: vi.fn() })
      await user.click(screen.getByRole('button', { name: 'تکمیل نصب' }))

      expect(fetchBody(fetchMock)).toMatchObject({
         admin: { phone: '09123456789' },
      })
   })

   it('omits the phone entirely when it is left blank', async () => {
      renderWizard()
      await reachAdminStep()
      fillAdmin()
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      const fetchMock = withFetch([
         { status: 201, json: { status: 'success' } },
      ])
      stubLocation({ origin: 'http://localhost', assign: vi.fn() })
      await user.click(screen.getByRole('button', { name: 'تکمیل نصب' }))

      expect(fetchBody(fetchMock).admin).not.toHaveProperty('phone')
   })
})

/** Everything up to the review screen, in order, once. */
async function reachSummary() {
   await reachAdminStep()
   fillAdmin()
   await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))
}

describe('install wizard — summary step', () => {
   it('shows what is about to be locked and submits the whole form', async () => {
      renderWizard()
      await reachSummary()

      expect(screen.getByText('owner@shop.ir')).toBeInTheDocument()
      expect(
         screen.getByText(/این بخش برای همیشه بسته می‌شود/)
      ).toBeInTheDocument()

      const fetchMock = withFetch([
         {
            status: 201,
            json: { status: 'success', redirectTo: '/admin/login' },
         },
      ])
      const assign = vi.fn()
      stubLocation({ origin: 'http://localhost', assign })

      await user.click(screen.getByRole('button', { name: 'تکمیل نصب' }))

      await waitFor(() => {
         expect(assign).toHaveBeenCalledWith('http://localhost/admin/login')
      })
      expect(fetchBody(fetchMock)).toMatchObject({
         admin: {
            name: 'Sara Ahmadi',
            email: 'owner@shop.ir',
            password: 'a long enough password',
            confirmPassword: 'a long enough password',
         },
         mail: { host: 'smtp.shop.ir', user: 'mailer@shop.ir' },
      })
   })

   it('reports an installation that the server refuses', async () => {
      renderWizard()
      await reachSummary()

      withFetch([
         {
            status: 409,
            json: { status: 'fail', message: 'ALREADY_INSTALLED' },
         },
      ])
      await user.click(screen.getByRole('button', { name: 'تکمیل نصب' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'این فروشگاه پیش‌تر نصب شده است.'
      )
   })

   it('reports a rate-limited completion', async () => {
      renderWizard()
      await reachSummary()

      withFetch([{ status: 429, json: { message: 'TOO MANY REQUESTS' } }])
      await user.click(screen.getByRole('button', { name: 'تکمیل نصب' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'تعداد تلاش‌ها بیش از حد مجاز است.'
      )
   })

   it('reports a network failure and stays on the summary', async () => {
      renderWizard()
      await reachSummary()

      const assign = vi.fn()
      stubLocation({ origin: 'http://localhost', assign })
      withFetch([{ reject: new Error('offline') }])

      await user.click(screen.getByRole('button', { name: 'تکمیل نصب' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'تکمیل نصب انجام نشد. دوباره تلاش کنید.'
      )
      expect(assign).not.toHaveBeenCalled()
   })

   it('falls back to a generic message for an unknown server code', async () => {
      renderWizard()
      await reachSummary()

      withFetch([{ status: 500, json: { message: 'SOMETHING_NEW' } }])
      await user.click(screen.getByRole('button', { name: 'تکمیل نصب' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'خطایی رخ داد. دوباره تلاش کنید.'
      )
   })

   it('also survives a response that is not JSON at all', async () => {
      renderWizard()
      await reachSummary()

      withFetch([{ status: 500, text: 'gateway timeout' }])
      await user.click(screen.getByRole('button', { name: 'تکمیل نصب' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'خطایی رخ داد. دوباره تلاش کنید.'
      )
   })

   it('can step back to the administrator form', async () => {
      renderWizard()
      await reachSummary()

      await user.click(screen.getByRole('button', { name: 'مرحله قبل' }))

      expect(screen.getByLabelText('نام و نام خانوادگی')).toBeInTheDocument()
   })
})

describe('install wizard — copy', () => {
   it('labels every step and shows the progress counter', () => {
      renderWizard()

      for (const label of [
         'بررسی سیستم',
         'تنظیم ایمیل',
         'حساب مدیر',
         'پایان',
      ]) {
         expect(screen.getByText(label)).toBeInTheDocument()
      }
      /* The stub translator does not run ICU number formatting, so the
         counter arrives as Latin digits; the production locale renders ۱/۴. */
      expect(screen.getByText('گام 1 از 4')).toBeInTheDocument()
   })

   it('marks the current step for assistive technology', () => {
      renderWizard()

      expect(
         screen.getByRole('listitem', { current: 'step' })
      ).toHaveTextContent('بررسی سیستم')
   })

   it('renders the optional phone field without requiring it', async () => {
      renderWizard()
      await reachAdminStep()

      const phone = screen.getByLabelText('شماره همراه (اختیاری)')
      expect(phone).toHaveValue('')
   })

   it('keeps the delivery failure message reachable through the shared table', async () => {
      renderWizard({ unavailable: null })
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      fireEvent.change(screen.getByLabelText('نشانی دریافت آزمایشی'), {
         target: { value: 'owner@shop.ir' },
      })
      /* No account yet: the server answers with its own code. */
      withFetch([
         {
            status: 400,
            json: { delivered: false, message: 'MAIL_PASSWORD_REQUIRED' },
         },
      ])
      await user.click(
         screen.getByRole('button', { name: 'ارسال ایمیل آزمایشی' })
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(
         'گذرواژه ایمیل را وارد کنید.'
      )
   })

   it('accepts an ISO-shaped success body without a delivered flag as no proof', async () => {
      renderWizard()
      await user.click(screen.getByRole('button', { name: 'مرحله بعد' }))

      fireEvent.change(screen.getByLabelText('میزبان SMTP'), {
         target: { value: 'smtp.shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('نام کاربری ایمیل'), {
         target: { value: 'mailer@shop.ir' },
      })
      fireEvent.change(screen.getByLabelText('گذرواژه ایمیل'), {
         target: { value: 'smtp-secret' },
      })
      fireEvent.change(screen.getByLabelText('نشانی دریافت آزمایشی'), {
         target: { value: 'owner@shop.ir' },
      })

      /* A 200 without `delivered: true` is not a proof of delivery. */
      withFetch([{ status: 200, json: { status: 'success' } }])
      await user.click(
         screen.getByRole('button', { name: 'ارسال ایمیل آزمایشی' })
      )

      expect(await screen.findByRole('alert')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'مرحله بعد' })).toBeDisabled()
   })

   it('pairs the CLI hint with the schema diagnostic', () => {
      renderWizard({ unavailable: 'schema_not_applied' })
      const hint = present(screen.getByText(/هیچ حسابی ساخته نشد/))

      expect(hint).toBeInTheDocument()
   })
})
